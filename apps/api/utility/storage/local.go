package storage

import (
	"context"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
)

// Local menyimpan objek di filesystem lokal dan menyajikannya lewat prefix URL
// statis (default /uploads).
type Local struct {
	dir       string
	urlPrefix string
}

// NewLocal membuat penyimpanan lokal. Direktori dibuat (best-effort) saat init;
// error pembuatan juga dicek ulang saat Save agar penyebabnya jelas.
func NewLocal(dir, urlPrefix string) (*Local, error) {
	if abs, err := filepath.Abs(dir); err == nil {
		dir = abs
	}
	if urlPrefix == "" {
		urlPrefix = "/uploads"
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return nil, fmt.Errorf("gagal membuat direktori upload %q: %w", dir, err)
	}
	return &Local{dir: dir, urlPrefix: strings.TrimRight(urlPrefix, "/")}, nil
}

// Dir mengembalikan direktori absolut penyimpanan lokal (dipakai untuk e.Static).
func (l *Local) Dir() string { return l.dir }

func (l *Local) Save(_ context.Context, key string, body io.Reader, _ string) (string, error) {
	path := filepath.Join(l.dir, filepath.Clean("/"+key))
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return "", fmt.Errorf("gagal menyiapkan direktori upload %q: %w", filepath.Dir(path), err)
	}
	f, err := os.Create(path)
	if err != nil {
		return "", fmt.Errorf("gagal membuat file %q: %w", path, err)
	}
	defer f.Close()
	if _, err := io.Copy(f, body); err != nil {
		return "", fmt.Errorf("gagal menulis file %q: %w", path, err)
	}
	return l.urlPrefix + "/" + key, nil
}

func (l *Local) Delete(_ context.Context, key string) error {
	path := filepath.Join(l.dir, filepath.Clean("/"+key))
	if err := os.Remove(path); err != nil && !os.IsNotExist(err) {
		return err
	}
	return nil
}
