// Package storage menyediakan abstraksi penyimpanan file (lokal atau S3)
// yang dipakai untuk upload (logo, ttd) dan mirror backup database.
package storage

import (
	"context"
	"fmt"
	"io"
	"os"
	"strings"
)

// Storage adalah abstraksi penyimpanan objek. Implementasi:
// Local (disk) dan S3 (S3-compatible seperti is3.cloudhost.id).
type Storage interface {
	// Save menulis objek dengan key tertentu dan mengembalikan URL publiknya.
	Save(ctx context.Context, key string, body io.Reader, contentType string) (string, error)
	// Delete menghapus objek berdasarkan key.
	Delete(ctx context.Context, key string) error
}

// env membaca environment variable, membuang komentar sebaris (godotenv tidak
// membuangnya) dan spasi berlebih.
func env(key string) string {
	v := strings.TrimSpace(os.Getenv(key))
	if i := strings.Index(v, " #"); i >= 0 {
		v = strings.TrimSpace(v[:i])
	}
	return v
}

// NewFromEnv membuat Storage untuk upload berdasarkan STORAGE_DRIVER.
// Default (tanpa env) = lokal agar kompatibel dengan perilaku sebelumnya.
func NewFromEnv(ctx context.Context) (Storage, error) {
	switch strings.ToLower(env("STORAGE_DRIVER")) {
	case "", "local":
		dir := env("UPLOAD_DIR")
		if dir == "" {
			dir = "./uploads"
		}
		return NewLocal(dir, "/uploads")

	case "s3":
		acl := env("S3_OBJECT_ACL")
		if acl == "" {
			acl = "public-read"
		}
		if acl == "none" || acl == "off" {
			acl = ""
		}
		return NewS3(ctx, s3ConfigFromEnv(env("S3_UPLOAD_PREFIX"), env("S3_PUBLIC_BASE_URL"), acl))

	default:
		return nil, fmt.Errorf("STORAGE_DRIVER tidak dikenal: %q (valid: local, s3)", env("STORAGE_DRIVER"))
	}
}

// NewBackupMirrorFromEnv membuat Storage khusus mirror backup. Mengembalikan
// (nil, nil) bila driver bukan s3, agar backup tetap berjalan lokal saja.
func NewBackupMirrorFromEnv(ctx context.Context) (Storage, error) {
	if strings.ToLower(env("STORAGE_DRIVER")) != "s3" {
		return nil, nil
	}
	return NewS3(ctx, s3ConfigFromEnv(env("S3_BACKUP_PREFIX"), "", ""))
}
