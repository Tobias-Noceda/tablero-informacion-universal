package boards

import (
	"errors"
	"log/slog"
	"net/http"
	"os"

	"github.com/Secreto31126/tesis/common/controllers/middleware"
	"github.com/Secreto31126/tesis/common/infrastructure"
	"github.com/Secreto31126/tesis/common/models"
	b_srv "github.com/Secreto31126/tesis/common/services/boards"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

type Controller struct {
	service *b_srv.BoardService
	logger  *slog.Logger
}

func NewController(boards *b_srv.BoardService) *Controller {
	logger := slog.New(slog.NewJSONHandler(os.Stdout, nil))
	return &Controller{boards, logger}
}

func (ctrl *Controller) RegisterRoutes(router gin.IRouter) {
	boardGroup := router.Group("/boards")
	{
		boardGroup.GET("", ctrl.GetUserBoards)
		boardGroup.GET("/:id", ctrl.GetBoard)
		boardGroup.POST("", ctrl.CreateBoard)
		boardGroup.DELETE("/:id", ctrl.DeleteBoard)

		boardGroup.GET("/:id/post-its", ctrl.GetBoardPostIts)

		boardGroup.GET("/:id/members", ctrl.GetMembers)
		boardGroup.PUT("/:id/members", ctrl.SetMember)
		boardGroup.DELETE("/:id/members/:user", ctrl.RemoveMember)

		boardGroup.POST("/:id/strands", ctrl.ConnectPostIts)
		boardGroup.PATCH("/:id/strands/:strand", ctrl.UpdateStrand)
		boardGroup.DELETE("/:id/strands/:strand", ctrl.DisconnectPostIts)

		boardGroup.PATCH("/:id/name", ctrl.UpdateBoardName)

	}
}

// A board the caller may not touch answers 404: whether it exists is not
// disclosed, the same rule groups and the vault follow.
func (ctrl *Controller) fail(c *gin.Context, err error) {
	if middleware.PlanLimit(c, err) {
		return
	}

	switch {
	case errors.Is(err, b_srv.ErrForbidden):
		c.JSON(http.StatusNotFound, gin.H{"error": "Board not found"})
	case errors.Is(err, infrastructure.ErrUserNotFound):
		c.JSON(http.StatusNotFound, gin.H{"error": "user_not_found"})
	case errors.Is(err, b_srv.ErrOrgNotFound):
		c.JSON(http.StatusNotFound, gin.H{"error": "org_not_found"})
	case errors.Is(err, b_srv.ErrInvalidRole):
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid_role"})
	case errors.Is(err, b_srv.ErrOwnerRole):
		c.JSON(http.StatusBadRequest, gin.H{"error": "owner_role"})
	case errors.Is(err, b_srv.ErrStrandNotFound):
		c.JSON(http.StatusNotFound, gin.H{"error": "strand_not_found"})
	case errors.Is(err, infrastructure.ErrCardNotOnBoard):
		c.JSON(http.StatusNotFound, gin.H{"error": "card_not_found"})
	case errors.Is(err, b_srv.ErrInvalidStrand):
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid_strand"})
	case errors.Is(err, b_srv.ErrRateLimited):
		c.JSON(http.StatusTooManyRequests, gin.H{"error": "rate_limited"})
	default:
		ctrl.logger.Error("board request failed", "error", err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
	}
}

func uuidParam(c *gin.Context, name string) (uuid.UUID, bool) {
	id, err := uuid.Parse(c.Param(name))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid uuid"})
		return uuid.Nil, false
	}
	return id, true
}

func bind(c *gin.Context, req any) bool {
	if err := c.ShouldBindJSON(req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return false
	}
	return true
}

// GetUserBoards godoc
// @Summary      List the caller's boards
// @Description  Every board the caller owns, is a member of, or reaches through an organization, each with the caller's role.
// @Tags         boards
// @Produce      json
// @Success      200  {array}   models.Board
// @Failure      401  {object}  map[string]string{"error": "string"}
// @Router       /boards [get]
func (ctrl *Controller) GetUserBoards(c *gin.Context) {
	boards, err := ctrl.service.GetUserBoards(middleware.Principal(c))
	if err != nil {
		ctrl.fail(c, err)
		return
	}

	c.JSON(http.StatusOK, boards)
}

// GetBoard godoc
// @Summary      Get a specific board
// @Description  Members only. Comes with what the plan of whoever pays for the board allows (limits), how many people reach it (seats_used) and how many more secrets the payer may store (secrets_left).
// @Tags         boards
// @Produce      json
// @Param        id   path      string  true  "Board UUID" format(uuid)
// @Success      200  {object}  models.Board
// @Failure      400  {object}  map[string]string{"error": "string"}
// @Failure      404  {object}  map[string]string{"error": "string"}
// @Router       /boards/{id} [get]
func (ctrl *Controller) GetBoard(c *gin.Context) {
	id, ok := uuidParam(c, "id")
	if !ok {
		return
	}

	board, err := ctrl.service.GetBoard(middleware.Principal(c), id)
	if err != nil {
		ctrl.fail(c, err)
		return
	}

	c.JSON(http.StatusOK, board)
}

// CreateBoard godoc
// @Summary      Create a new board
// @Description  The caller becomes its owner. With org, the board belongs to that organization (the caller must be in it).
// @Tags         boards
// @Accept       json
// @Produce      json
// @Param        request  body      CreateBoardRequest  true  "Board creation payload"
// @Success      201      {object}  models.Board
// @Failure      400      {object}  map[string]string{"error": "string"}
// @Failure      402      {object}  map[string]string{"error": "plan_limit"}  "limit: boards"
// @Failure      404      {object}  map[string]string{"error": "string"}  "org_not_found"
// @Router       /boards [post]
func (ctrl *Controller) CreateBoard(c *gin.Context) {
	var req CreateBoardRequest
	if !bind(c, &req) {
		return
	}

	board, err := ctrl.service.CreateBoard(middleware.Principal(c), req.Name, req.Org)
	if err != nil {
		ctrl.fail(c, err)
		return
	}

	c.JSON(http.StatusCreated, board)
}

// DeleteBoard godoc
// @Summary      Delete a board
// @Description  Owner only. Permanently deletes a board and its contents.
// @Tags         boards
// @Param        id   path      string  true  "Board UUID" format(uuid)
// @Success      204  "No Content"
// @Failure      400  {object}  map[string]string{"error": "string"}
// @Failure      404  {object}  map[string]string{"error": "string"}
// @Router       /boards/{id} [delete]
func (ctrl *Controller) DeleteBoard(c *gin.Context) {
	id, ok := uuidParam(c, "id")
	if !ok {
		return
	}

	if err := ctrl.service.DeleteBoard(middleware.Principal(c), id); err != nil {
		ctrl.fail(c, err)
		return
	}

	c.Status(http.StatusNoContent)
}

// GetBoardPostIts godoc
// @Summary      Get post-its for a board
// @Description  Members only.
// @Tags         boards, post-its
// @Produce      json
// @Param        id   path      string  true  "Board UUID" format(uuid)
// @Success      200  {array}   models.PostIt
// @Failure      400  {object}  map[string]string{"error": "string"}
// @Failure      404  {object}  map[string]string{"error": "string"}
// @Router       /boards/{id}/post-its [get]
func (ctrl *Controller) GetBoardPostIts(c *gin.Context) {
	id, ok := uuidParam(c, "id")
	if !ok {
		return
	}

	postIts, err := ctrl.service.GetBoardPostIts(middleware.Principal(c), id)
	if err != nil {
		ctrl.fail(c, err)
		return
	}

	c.JSON(http.StatusOK, postIts)
}

// GetMembers godoc
// @Summary      List who is on a board
// @Description  Anyone on the board. The owner comes first.
// @Tags         boards, members
// @Produce      json
// @Param        id   path      string  true  "Board UUID" format(uuid)
// @Success      200  {array}   models.BoardMemberSummary
// @Failure      404  {object}  map[string]string{"error": "string"}
// @Router       /boards/{id}/members [get]
func (ctrl *Controller) GetMembers(c *gin.Context) {
	id, ok := uuidParam(c, "id")
	if !ok {
		return
	}

	members, err := ctrl.service.Members(middleware.Principal(c), id)
	if err != nil {
		ctrl.fail(c, err)
		return
	}

	c.JSON(http.StatusOK, members)
}

// SetMember godoc
// @Summary      Share a board, or change someone's role on it
// @Description  Owner only. The user is named by the email they registered with.
// @Tags         boards, members
// @Accept       json
// @Produce      json
// @Param        id       path      string             true  "Board UUID" format(uuid)
// @Param        request  body      SetMemberRequest   true  "Who and with which role"
// @Success      200      {object}  models.BoardMemberSummary
// @Failure      400      {object}  map[string]string{"error": "invalid_role | owner_role"}
// @Failure      402      {object}  map[string]string{"error": "plan_limit"}  "limit: seats"
// @Failure      404      {object}  map[string]string{"error": "user_not_found"}
// @Router       /boards/{id}/members [put]
func (ctrl *Controller) SetMember(c *gin.Context) {
	id, ok := uuidParam(c, "id")
	if !ok {
		return
	}

	var req SetMemberRequest
	if !bind(c, &req) {
		return
	}

	member, err := ctrl.service.SetMember(middleware.Principal(c), id, req.Email, req.Role)
	if err != nil {
		ctrl.fail(c, err)
		return
	}

	c.JSON(http.StatusOK, member)
}

// RemoveMember godoc
// @Summary      Remove someone from a board
// @Description  Owner only, or the member themselves leaving. What they kept on the board is destroyed.
// @Tags         boards, members
// @Param        id    path  string  true  "Board UUID" format(uuid)
// @Param        user  path  string  true  "User id"
// @Success      204   "No Content"
// @Failure      400   {object}  map[string]string{"error": "owner_role"}
// @Failure      404   {object}  map[string]string{"error": "string"}
// @Router       /boards/{id}/members/{user} [delete]
func (ctrl *Controller) RemoveMember(c *gin.Context) {
	id, ok := uuidParam(c, "id")
	if !ok {
		return
	}

	if err := ctrl.service.RemoveMember(middleware.Principal(c), id, c.Param("user")); err != nil {
		ctrl.fail(c, err)
		return
	}

	c.Status(http.StatusNoContent)
}

// UpdateBoardName godoc
// @Summary      Update board name
// @Description  Owner only.
// @Tags         boards
// @Accept       json
// @Param        id       path      string                  true  "Board UUID" format(uuid)
// @Param        request  body      UpdateBoardNameRequest  true  "Board name update payload"
// @Success      204      "No Content"
// @Failure      400      {object}  map[string]string{"error": "string"}
// @Failure      404      {object}  map[string]string{"error": "string"}
// @Router       /boards/{id}/name [patch]
func (ctrl *Controller) UpdateBoardName(c *gin.Context) {
	id, ok := uuidParam(c, "id")
	if !ok {
		return
	}

	var req UpdateBoardNameRequest
	if !bind(c, &req) {
		return
	}

	if err := ctrl.service.UpdateBoardName(middleware.Principal(c), id, req.Name); err != nil {
		ctrl.fail(c, err)
		return
	}

	c.Status(http.StatusNoContent)
}

// ConnectPostIts godoc
// @Summary      Connect two post-its
// @Description  Editors only. Creates a strand between a source and a target post-it, optionally with a label, arrows, a width and a palette colour.
// @Tags         boards, strands
// @Accept       json
// @Param        id       path      string         true  "Board UUID" format(uuid)
// @Param        request  body      StrandRequest  true  "Strand payload"
// @Success      201      {object}  models.Strand
// @Failure      400      {object}  map[string]string{"error": "string"}  "invalid_strand"
// @Failure      404      {object}  map[string]string{"error": "string"}
// @Router       /boards/{id}/strands [post]
func (ctrl *Controller) ConnectPostIts(c *gin.Context) {
	id, ok := uuidParam(c, "id")
	if !ok {
		return
	}

	var req StrandRequest
	if !bind(c, &req) {
		return
	}

	strand, err := ctrl.service.ConnectPostIts(middleware.Principal(c), id, req.Source, req.Target, req.StrandStyle)
	if err != nil {
		ctrl.fail(c, err)
		return
	}

	c.JSON(http.StatusCreated, strand)
}

// UpdateStrand godoc
// @Summary      Restyle a strand
// @Description  Editors only. Changes the fields sent (label, arrow, width, color); an empty value goes back to the default.
// @Tags         boards, strands
// @Accept       json
// @Param        id       path      string              true  "Board UUID"  format(uuid)
// @Param        strand   path      string              true  "Strand UUID" format(uuid)
// @Param        request  body      models.StrandPatch  true  "Fields to change"
// @Success      200      {object}  models.Strand
// @Failure      400      {object}  map[string]string{"error": "string"}  "invalid_strand"
// @Failure      404      {object}  map[string]string{"error": "string"}  "strand_not_found"
// @Router       /boards/{id}/strands/{strand} [patch]
func (ctrl *Controller) UpdateStrand(c *gin.Context) {
	id, ok := uuidParam(c, "id")
	if !ok {
		return
	}

	strandID, ok := uuidParam(c, "strand")
	if !ok {
		return
	}

	var patch models.StrandPatch
	if !bind(c, &patch) {
		return
	}

	strand, err := ctrl.service.UpdateStrand(middleware.Principal(c), id, strandID, patch)
	if err != nil {
		ctrl.fail(c, err)
		return
	}

	c.JSON(http.StatusOK, strand)
}

// DisconnectPostIts godoc
// @Summary      Disconnect two post-its
// @Description  Editors only. Removes a strand.
// @Tags         boards, strands
// @Param        id       path      string         true  "Board UUID"  format(uuid)
// @Param        strand   path      string         true  "Strand UUID" format(uuid)
// @Success      204      "No Content"
// @Failure      400      {object}  map[string]string{"error": "string"}
// @Failure      404      {object}  map[string]string{"error": "string"}
// @Router       /boards/{id}/strands/{strand} [delete]
func (ctrl *Controller) DisconnectPostIts(c *gin.Context) {
	id, ok := uuidParam(c, "id")
	if !ok {
		return
	}

	strand, ok := uuidParam(c, "strand")
	if !ok {
		return
	}

	if err := ctrl.service.DisconnectPostIts(middleware.Principal(c), id, strand); err != nil {
		ctrl.fail(c, err)
		return
	}

	c.Status(http.StatusNoContent)
}
