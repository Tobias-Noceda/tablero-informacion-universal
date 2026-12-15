//go:build integration

package redis

import (
	"context"
	"testing"
	"time"

	"github.com/Secreto31126/tesis/common/infrastructure"
	"github.com/google/uuid"
)

func TestRedis_PostItResultKeepsWhenItWasFetched(t *testing.T) {
	db := integrationCache(t)
	id := uuid.New()

	// A result stored before results said their age is a miss, not an empty one.
	if err := db.client.Set(context.Background(), id.String(), `{"value":"old"}`, time.Minute).Err(); err != nil {
		t.Fatal(err)
	}
	if got, err := db.FindPostItResult(id); err == nil {
		t.Fatalf("read a bare result as %+v", got)
	}

	stored := &infrastructure.CardResult{Data: "1465.5", FetchedAt: time.Now().Add(-time.Minute), Lifetime: 600}
	if err := db.AddPostItResult(id, stored); err != nil {
		t.Fatalf("add: %v", err)
	}
	got, err := db.FindPostItResult(id)
	if err != nil {
		t.Fatalf("find: %v", err)
	}
	if got.Data != stored.Data || !got.FetchedAt.Equal(stored.FetchedAt) || got.Lifetime != 600 {
		t.Errorf("got %+v, want %+v", got, stored)
	}
	if ttl := db.client.TTL(context.Background(), resultKey(id)).Val(); ttl <= 590*time.Second || ttl > 600*time.Second {
		t.Errorf("ttl = %v, want the lifetime", ttl)
	}

	if err := db.DropPostItResult(id); err != nil {
		t.Fatalf("drop: %v", err)
	}
	if _, err := db.FindPostItResult(id); err == nil {
		t.Error("the result survived the drop")
	}
}
