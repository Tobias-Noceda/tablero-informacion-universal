package infrastructure

import (
	"errors"

	"github.com/Secreto31126/tesis/common/models"
	"github.com/google/uuid"
)

// ErrStrandNotFound reports a strand that is not on the board.
var ErrStrandNotFound = errors.New("strand not found")

// ErrCardNotOnBoard reports a strand towards a card that is not on the board.
var ErrCardNotOnBoard = errors.New("card not on the board")

// ErrPostItNotOnBoard reports a card that is not on the board.
var ErrPostItNotOnBoard = errors.New("post-it not on the board")

type Database interface {
	// Find every board the user owns or is a member of, and every board of
	// the given organizations
	FindUserBoards(user string, orgs []uuid.UUID) ([]models.Board, error)
	// Find all the board post-its
	FindBoardPostIts(id uuid.UUID) ([]models.PostIts, error)
	// Find a given postIt
	FindPostIt(id uuid.UUID) (*models.PostIts, error)
	// Find a given board
	FindBoard(id uuid.UUID) (*models.Board, error)
	// Delete a given PostIt
	DeletePostIt(id uuid.UUID) ([]models.Strand, error)
	// Delete a given Board
	DeleteBoard(id uuid.UUID) error
	// Updates a given PostIt
	UpdatePostIt(id uuid.UUID, set map[string]any) error
	// Creates a PostIt
	CreatePostIt(postIt *models.PostIts, title models.BoardPostItTitle, ptype string, pos models.Position) (*models.PostIts, error)
	// Counts the boards user owns outside any organization
	CountPersonalBoards(user string) (int64, error)
	// Counts the boards of an organization
	CountOrgBoards(org uuid.UUID) (int64, error)
	// Creates a Board, in an organization when org is set
	CreateBoard(name, owner string, org *uuid.UUID) (*models.Board, error)
	// Adds a member to a board, or changes the role of one already on it
	SetBoardMember(boardID uuid.UUID, user string, role models.BoardRole) error
	// Removes a member from a board
	RemoveBoardMember(boardID uuid.UUID, user string) error
	// Disconnects a strand
	DisconnectPostIts(boardID, strandID uuid.UUID) error
	// Connects the strand's source and target, giving the strand a new id.
	// Both cards must be on the board.
	ConnectPostIts(boardID uuid.UUID, strand models.Strand) (*models.Strand, error)
	// Changes a strand's style and returns the strand, or ErrStrandNotFound
	UpdateStrand(boardID, strandID uuid.UUID, patch models.StrandPatch) (*models.Strand, error)
	// Move Post It
	MovePostIt(boardID, postItID uuid.UUID, pos models.Position) error
	// Changes a card's style on its board and returns the style, or
	// ErrPostItNotOnBoard
	StylePostIt(boardID, postItID uuid.UUID, patch models.CardStylePatch) (*models.CardStyle, error)
	// Change a Post It title
	EditTitlePostIt(boardID, postItID uuid.UUID, title models.BoardPostItTitle) error
	// Raises a card's revision on its board after its settings change, so
	// the board's change stream reaches everyone who has it open
	BumpPostIt(boardID, postItID uuid.UUID) error
	// Update board's name
	UpdateBoardName(id uuid.UUID, name string) error
}
