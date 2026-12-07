package service

import (
	"api/repository"
	"api/utility/storage"
	"context"
	"mime"
	"mime/multipart"
	"path/filepath"
	"strings"
)

type SettingService interface {
	GetAll() (map[string]string, error)
	Update(settings map[string]string) error
	// Upload menyimpan file ke storage (lokal/S3) dan mengembalikan URL publik.
	Upload(file *multipart.FileHeader, prefix string) (string, error)
}

type settingService struct {
	settingRepo repository.SettingRepository
	store       storage.Storage
}

func NewSettingService(settingRepo repository.SettingRepository, store storage.Storage) SettingService {
	return &settingService{
		settingRepo: settingRepo,
		store:       store,
	}
}

func (s *settingService) GetAll() (map[string]string, error) {
	return s.settingRepo.GetAll()
}

func (s *settingService) Update(settings map[string]string) error {
	return s.settingRepo.SetMany(settings)
}

func (s *settingService) Upload(file *multipart.FileHeader, prefix string) (string, error) {
	src, err := file.Open()
	if err != nil {
		return "", err
	}
	defer src.Close()

	// Generate nama file: prefix + ekstensi asli (fallback .png bila tak didukung).
	ext := strings.ToLower(filepath.Ext(file.Filename))
	if ext != ".png" && ext != ".jpg" && ext != ".jpeg" && ext != ".gif" {
		ext = ".png"
	}
	filename := prefix + ext

	contentType := mime.TypeByExtension(ext)
	if contentType == "" {
		contentType = "application/octet-stream"
	}

	return s.store.Save(context.Background(), filename, src, contentType)
}
