package redis

import (
	"context"
	"encoding/json"
	"os"
	"time"

	"github.com/Secreto31126/tesis/common/infrastructure"
	"github.com/google/uuid"
	"github.com/redis/go-redis/v9"
)

const (
	REDIS_URL       = "redis://redis:6379/"
	REQUEST_TIMEOUT = 5 * time.Second
)

type RedisDB struct {
	client *redis.Client
}

func New() (*RedisDB, error) {
	db := &RedisDB{}

	url := os.Getenv("REDIS_URL")
	if url == "" {
		url = REDIS_URL
	}

	opt, err := redis.ParseURL(url)
	if err != nil {
		return nil, err
	}

	db.client = redis.NewClient(opt)

	return db, nil
}

func (db *RedisDB) Close() error {
	return db.client.Close()
}

func timeout() (context.Context, context.CancelFunc) {
	return context.WithTimeout(context.Background(), REQUEST_TIMEOUT)
}

// resultKey names a card's cached result. Results used to be stored bare under
// the card's id; the prefix keeps those from being read as a CardResult.
func resultKey(id uuid.UUID) string {
	return "result:" + id.String()
}

func (db *RedisDB) FindPostItResult(id uuid.UUID) (*infrastructure.CardResult, error) {
	ctx, cancel := timeout()
	defer cancel()

	val, err := db.client.Get(ctx, resultKey(id)).Bytes()
	if err != nil {
		return nil, err
	}

	var result infrastructure.CardResult
	if err := json.Unmarshal(val, &result); err != nil {
		return nil, err
	}

	return &result, nil
}

func (db *RedisDB) AddPostItResult(id uuid.UUID, result *infrastructure.CardResult) error {
	ctx, cancel := timeout()
	defer cancel()
	encoded, err := json.Marshal(result)
	if err != nil {
		return err
	}

	return db.client.Set(ctx, resultKey(id), encoded, time.Duration(result.Lifetime)*time.Second).Err()
}

func (db *RedisDB) DropPostItResult(id uuid.UUID) error {
	ctx, cancel := timeout()
	defer cancel()

	return db.client.Del(ctx, resultKey(id)).Err()
}
