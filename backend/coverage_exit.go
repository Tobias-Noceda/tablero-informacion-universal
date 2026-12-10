//go:build coverage

package main

import (
	"os"
	"os/signal"
	"syscall"
)

// A binary built with -cover writes its counters only when it exits by
// itself, and stopping the container kills it with a signal. Built in for the
// end-to-end tests only (frontend/e2e/docker-compose.e2e.yaml).
func init() {
	stop := make(chan os.Signal, 1)
	signal.Notify(stop, syscall.SIGTERM, os.Interrupt)
	go func() {
		<-stop
		os.Exit(0)
	}()
}
