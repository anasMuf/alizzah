package storage

import (
	"bytes"
	"context"
	"fmt"
	"io"
	"strconv"
	"strings"

	"github.com/aws/aws-sdk-go-v2/aws"
	awsconfig "github.com/aws/aws-sdk-go-v2/config"
	"github.com/aws/aws-sdk-go-v2/credentials"
	"github.com/aws/aws-sdk-go-v2/service/s3"
	"github.com/aws/aws-sdk-go-v2/service/s3/types"
)

// S3Config menampung parameter koneksi S3-compatible.
type S3Config struct {
	Endpoint        string
	Region          string
	Bucket          string
	AccessKeyID     string
	SecretAccessKey string
	ForcePathStyle  bool
	Prefix          string // prefix key, mis. "uploads/" atau "backups/alizzah/"
	PublicBaseURL   string // basis URL publik; kosong = endpoint/bucket/
	ACL             string // canned ACL objek; kosong = tidak diset
}

// S3 menyimpan objek di S3-compatible storage dan mengembalikan URL publiknya.
type S3 struct {
	client     *s3.Client
	bucket     string
	prefix     string
	publicBase string
	acl        string
}

func s3ConfigFromEnv(prefix, publicBase, acl string) S3Config {
	forcePathStyle := true
	if v := env("S3_FORCE_PATH_STYLE"); v != "" {
		if b, err := strconv.ParseBool(v); err == nil {
			forcePathStyle = b
		}
	}
	return S3Config{
		Endpoint:        env("S3_ENDPOINT"),
		Region:          env("S3_REGION"),
		Bucket:          env("S3_BUCKET"),
		AccessKeyID:     env("S3_ACCESS_KEY_ID"),
		SecretAccessKey: env("S3_SECRET_ACCESS_KEY"),
		ForcePathStyle:  forcePathStyle,
		Prefix:          prefix,
		PublicBaseURL:   publicBase,
		ACL:             acl,
	}
}

// NewS3 membuat klien S3 berdasarkan konfigurasi.
func NewS3(ctx context.Context, cfg S3Config) (*S3, error) {
	if cfg.Endpoint == "" || cfg.Bucket == "" || cfg.AccessKeyID == "" || cfg.SecretAccessKey == "" {
		return nil, fmt.Errorf("konfigurasi S3 tidak lengkap (perlu S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY)")
	}
	region := cfg.Region
	if region == "" {
		region = "us-east-1"
	}
	awsCfg, err := awsconfig.LoadDefaultConfig(ctx,
		awsconfig.WithRegion(region),
		awsconfig.WithCredentialsProvider(credentials.NewStaticCredentialsProvider(cfg.AccessKeyID, cfg.SecretAccessKey, "")),
	)
	if err != nil {
		return nil, fmt.Errorf("memuat konfigurasi AWS: %w", err)
	}

	client := s3.NewFromConfig(awsCfg, func(o *s3.Options) {
		o.BaseEndpoint = aws.String(cfg.Endpoint)
		o.UsePathStyle = cfg.ForcePathStyle
		// S3-compatible (mis. Ceph RGW di is3) sering menolak checksum otomatis
		// SDK v2 (XAmzContentSHA256Mismatch). Kirim checksum hanya bila wajib.
		o.RequestChecksumCalculation = aws.RequestChecksumCalculationWhenRequired
		o.ResponseChecksumValidation = aws.ResponseChecksumValidationWhenRequired
	})

	prefix := strings.TrimSpace(cfg.Prefix)
	if prefix != "" && !strings.HasSuffix(prefix, "/") {
		prefix += "/"
	}
	prefix = strings.TrimPrefix(prefix, "/")

	publicBase := strings.TrimSpace(cfg.PublicBaseURL)
	if publicBase == "" {
		publicBase = strings.TrimRight(cfg.Endpoint, "/") + "/" + cfg.Bucket + "/"
	}
	if !strings.HasSuffix(publicBase, "/") {
		publicBase += "/"
	}

	return &S3{
		client:     client,
		bucket:     cfg.Bucket,
		prefix:     prefix,
		publicBase: publicBase,
		acl:        cfg.ACL,
	}, nil
}

func (s *S3) objectKey(key string) string {
	return s.prefix + strings.TrimLeft(key, "/")
}

func (s *S3) publicURL(key string) string {
	return s.publicBase + s.objectKey(key)
}

func (s *S3) Save(ctx context.Context, key string, body io.Reader, contentType string) (string, error) {
	objKey := s.objectKey(key)

	// PutObject butuh ukuran/seekable; buffer bila reader tidak seekable
	// (upload kecil; backup memakai *os.File yang seekable).
	reader := body
	if _, ok := body.(io.ReadSeeker); !ok {
		buf, err := io.ReadAll(body)
		if err != nil {
			return "", fmt.Errorf("membaca data upload: %w", err)
		}
		reader = bytes.NewReader(buf)
	}

	input := &s3.PutObjectInput{
		Bucket: aws.String(s.bucket),
		Key:    aws.String(objKey),
		Body:   reader,
	}
	if contentType != "" {
		input.ContentType = aws.String(contentType)
	}
	if s.acl != "" {
		input.ACL = types.ObjectCannedACL(s.acl)
	}

	if _, err := s.client.PutObject(ctx, input); err != nil {
		return "", fmt.Errorf("unggah ke S3 gagal: %w", err)
	}
	return s.publicURL(key), nil
}

func (s *S3) Delete(ctx context.Context, key string) error {
	_, err := s.client.DeleteObject(ctx, &s3.DeleteObjectInput{
		Bucket: aws.String(s.bucket),
		Key:    aws.String(s.objectKey(key)),
	})
	return err
}
