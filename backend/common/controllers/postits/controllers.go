package postits

import (
	"errors"
	"net/http"
	"strconv"
	"time"

	"github.com/Secreto31126/tesis/common/controllers/middleware"
	"github.com/Secreto31126/tesis/common/infrastructure"
	"github.com/Secreto31126/tesis/common/models"
	srv "github.com/Secreto31126/tesis/common/services/postits"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

type Controller struct {
	service *srv.PostItsService
}

func NewController(service *srv.PostItsService) *Controller {
	return &Controller{
		service: service,
	}
}

func (ctrl *Controller) RegisterRoutes(router gin.IRouter) {
	boardGroup := router.Group("/post-its")
	{
		boardGroup.POST("", ctrl.CreatePostIt)
		boardGroup.POST("/preview", ctrl.PreviewPostIt)
		boardGroup.GET("/:id", ctrl.ExecutePostIt)
		boardGroup.DELETE("/:id", ctrl.DeletePostIt)
		boardGroup.POST("/:id/duplicate", ctrl.DuplicatePostIt)

		boardGroup.GET("/:id/settings", ctrl.GetPostIt)
		boardGroup.PATCH("/:id/settings", ctrl.EditPostIt)
		boardGroup.PATCH("/:id/position", ctrl.MovePostIt)
		boardGroup.PATCH("/:id/title", ctrl.EditTitlePostIt)
		boardGroup.PATCH("/:id/style", ctrl.StylePostIt)
	}
}

// CreatePostIt godoc
// @Summary      Create a post-it
// @Description  Create a new post-it from scratch or following a Well-Known.
// @Tags         post-its
// @Param        body {CreatePostItRequest}  "Post-it data"
// @Success      201  {object}	models.PostIt
// @Failure      400  {object}  map[string]string{"error": "string"}
// @Failure      500  {object}  map[string]string{"error": "string"}
// @Router       /post-its/ [post]
func (ctrl *Controller) CreatePostIt(c *gin.Context) {
	var req CreatePostItRequest

	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": err.Error(),
		})
		return
	}

	newPostIt := &models.PostIts{
		Board:     req.Board,
		WellKnown: req.WellKnown,
		Params:    req.Params,
		Resource:  req.Resource.URL,
		Request:   req.Request,
		Response:  req.Response,
		Query:     req.Query,
		Rate:      req.Rate,
		Envs:      req.Envs,
		Bindings:  req.Bindings,
	}

	postIt, err := ctrl.service.CreatePostIt(middleware.Principal(c), req.Title, newPostIt)
	if err != nil {
		fail(c, err)
		return
	}

	c.JSON(http.StatusCreated, postIt)
}

// PreviewPostIt godoc
// @Summary      Try a card's request
// @Description  Runs a one-off card's request as the caller (an editor of the board) without saving it, and answers its outputs, or the whole JSON response when it has none. Limited per user; closed to access tokens.
// @Tags         post-its
// @Accept       json
// @Param        body body PreviewPostItRequest true "The request being written"
// @Success      200  {object}  srv.Preview
// @Failure      400  {object}  map[string]string{"error": "string"}
// @Failure      404  {object}  map[string]string{"error": "string"}
// @Failure      429  {object}  map[string]string{"error": "string"}
// @Failure      502  {object}  map[string]string{"error": "string", "code": "string"}
// @Router       /post-its/preview [post]
func (ctrl *Controller) PreviewPostIt(c *gin.Context) {
	var req PreviewPostItRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	preview, err := ctrl.service.PreviewPostIt(middleware.Principal(c), &models.PostIts{
		Board:    req.Board,
		Resource: req.Resource.URL,
		Request:  req.Request,
		Response: req.Response,
		Query:    req.Query,
		Bindings: req.Bindings,
	})
	if err != nil {
		fail(c, err)
		return
	}

	c.Writer.Header().Set("Cache-Control", "no-store")
	c.JSON(http.StatusOK, preview)
}

// DuplicatePostIt godoc
// @Summary      Duplicate a card
// @Description  Copies a card next to it on its board (settings, title, style). Editors only; the copy runs as the caller, who must be allowed to use its credentials, and counts against the board's plan.
// @Tags         post-its
// @Param        id   path      string  true  "Post-it UUID" format(uuid)
// @Success      201  {object}  models.BoardPostIt
// @Failure      400  {object}  map[string]string{"error": "string"}
// @Failure      402  {object}  map[string]string{"error": "string"}
// @Failure      403  {object}  map[string]string{"error": "string"}
// @Failure      404  {object}  map[string]string{"error": "string"}
// @Router       /post-its/{id}/duplicate [post]
func (ctrl *Controller) DuplicatePostIt(c *gin.Context) {
	id, err := uuid.Parse(c.Param("id"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid uuid"})
		return
	}

	copied, err := ctrl.service.DuplicatePostIt(middleware.Principal(c), id)
	if err != nil {
		fail(c, err)
		return
	}

	c.JSON(http.StatusCreated, copied)
}

// GetPostIt godoc
// @Summary      Get a post-it settings
// @Description  Retrieve a post-it settings by UUID.
// @Tags         post-its
// @Param        id   path      string  true  "Post-it UUID" format(uuid)
// @Success      200  {object}	models.PostIt
// @Failure      400  {object}  map[string]string{"error": "string"}
// @Failure      500  {object}  map[string]string{"error": "string"}
// @Router       /post-its/{id}/settings [get]
func (ctrl *Controller) GetPostIt(c *gin.Context) {
	idParam := c.Param("id")

	id, err := uuid.Parse(idParam)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": "invalid uuid",
		})
		return
	}

	postIt, err := ctrl.service.GetPostIt(middleware.Principal(c), id)
	if err != nil {
		fail(c, err)
		return
	}

	c.JSON(http.StatusOK, postIt)
}

// DeletePostIt godoc
// @Summary      Delete a post-it
// @Description  Permanently deletes a post-it and its contents by UUID.
// @Tags         post-its
// @Param        id   path      string  true  "Board UUID" format(uuid)
// @Success      200  {array}   models.Strand The deleted strands
// @Failure      400  {object}  map[string]string{"error": "string"}
// @Failure      500  {object}  map[string]string{"error": "string"}
// @Router       /post-its/{id} [delete]
func (ctrl *Controller) DeletePostIt(c *gin.Context) {
	idParam := c.Param("id")

	id, err := uuid.Parse(idParam)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": "invalid uuid",
		})
		return
	}

	strands, err := ctrl.service.DeletePostIt(middleware.Principal(c), id)
	if err != nil {
		fail(c, err)
		return
	}

	c.JSON(http.StatusOK, strands)
}

// ExecutePostIt godoc
// @Summary      Execute a post-it to fetch its data
// @Description  Execute a post-it. The answer may be reused by the browser while it stands: max-age is the card's rate (or the plan's minimum), Age how long ago its source was asked.
// @Tags         post-its
// @Accept       json
// @Param        id       path      string                  true  "Post-it UUID" format(uuid)
// @Param        fresh    query     string                  false "1 skips the cache: 402 plan_limit (force_refresh) unless the board's plan allows it, 429 rate_limited more than once every 10 s"
// @Param        X-Fresh  header    string                  false "1 is fresh=1 whose answer may be kept, in place of the one kept for this address"
// @Success      200      {object}  any
// @Failure      400      {object}  map[string]string{"error": "string"}
// @Failure      500      {object}  map[string]string{"error": "string"}
// @Router       /post-its/{id} [get]
func (ctrl *Controller) ExecutePostIt(c *gin.Context) {
	idParam := c.Param("id")

	id, err := uuid.Parse(idParam)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": "invalid uuid",
		})
		return
	}

	postIt, err := ctrl.service.GetPostIt(middleware.Principal(c), id)
	if err != nil {
		fail(c, err)
		return
	}

	// ?fresh=1 skips the cached result (the card detail's refresh button),
	// on a board whose plan allows it and once every few seconds per card.
	// As a header the address stays the card's own, so the browser replaces
	// the copy it had instead of going back to it later.
	freshQuery := c.Query("fresh") == "1"
	execute := ctrl.service.ExecutePostIt
	if freshQuery || c.GetHeader("X-Fresh") == "1" {
		execute = ctrl.service.RefreshPostIt
	}

	result, err := execute(postIt)
	if err != nil {
		fail(c, err)
		return
	}

	if freshQuery {
		c.Header("Cache-Control", "no-store")
	} else {
		cacheFor(c, result)
	}
	c.JSON(http.StatusOK, result.Data)
}

// unratedMaxAge is how long, in seconds, the browser keeps the answer of a
// card without a rate: one that fetches nothing and stands until it is edited.
const unratedMaxAge = 10

// cacheFor lets the browser reuse a result, without asking again, until the
// moment the card's source is due to be asked again. There is nothing to
// revalidate with: the edit of a card changes the address it is asked at.
func cacheFor(c *gin.Context, result *infrastructure.CardResult) {
	if result.Lifetime <= 0 {
		c.Header("Cache-Control", "private, max-age="+strconv.Itoa(unratedMaxAge))
		return
	}
	c.Header("Cache-Control", "private, max-age="+strconv.Itoa(result.Lifetime))
	c.Header("Age", strconv.Itoa(result.Age(time.Now())))
}

// EditPostIt godoc
// @Summary      Update a post-it settings
// @Description  Update the editable settings of a post-it. Only the provided fields are changed.
// @Tags         post-its
// @Accept       json
// @Param        id       path      string               true  "Post-it UUID" format(uuid)
// @Param        request  body      UpdatePostItRequest  true  "Post-it settings update payload"
// @Success      204      "No Content"
// @Failure      400      {object}  map[string]string{"error": "string"}
// @Failure      500      {object}  map[string]string{"error": "string"}
// @Router       /post-its/{id}/settings [patch]
func (ctrl *Controller) EditPostIt(c *gin.Context) {
	idParam := c.Param("id")

	id, err := uuid.Parse(idParam)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": "invalid uuid",
		})
		return
	}

	var req UpdatePostItRequest

	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": err.Error(),
		})
		return
	}

	set := map[string]any{}
	if req.Params != nil {
		set["params"] = req.Params
	}
	if req.Bindings != nil {
		set["bindings"] = req.Bindings
	}
	if req.Query != nil {
		set["query"] = req.Query
	}
	if req.Response != nil {
		set["response"] = *req.Response
	}
	if req.Rate != nil {
		set["rate"] = *req.Rate
	}
	if req.Resource != nil {
		set["resource"] = *req.Resource
	}
	if req.Request != nil {
		set["request"] = *req.Request
	}

	if len(set) == 0 {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": "no fields to update",
		})
		return
	}

	err = ctrl.service.UpdatePostIt(middleware.Principal(c), id, set)
	if err != nil {
		fail(c, err)
		return
	}

	c.Status(http.StatusNoContent)
}

// MovePostIt godoc
// @Summary      Move a post-it in the board
// @Description  Changes position of a post-it.
// @Tags         post-its
// @Accept       json
// @Param        id       path      string             true  "Post-It UUID" format(uuid)
// @Param        request  body      MovePostItRequest  true  "Post-It name update payload"
// @Success      204      "No Content"
// @Failure      400      {object}  map[string]string{"error": "string"}
// @Failure      500      {object}  map[string]string{"error": "string"}
// @Router       /post-its/{id}/position [put]
func (ctrl *Controller) MovePostIt(c *gin.Context) {
	idParam := c.Param("id")

	id, err := uuid.Parse(idParam)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": "invalid uuid",
		})
		return
	}

	var req MovePostItRequest

	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": err.Error(),
		})
		return
	}

	err = ctrl.service.MovePostIt(middleware.Principal(c), id, models.Position{X: *req.X, Y: *req.Y})
	if err != nil {
		fail(c, err)
		return
	}

	c.Status(http.StatusNoContent)
}

// EditTitlePostIt godoc
// @Summary      Edit a post-it title
// @Description  Changes the rendered title of a post-it.
// @Tags         post-its
// @Accept       json
// @Param        id       path      string                    true  "Post-It UUID" format(uuid)
// @Param        request  body      UpdatePostItTitleRequest  true  "Post-It name update payload"
// @Success      204      "No Content"
// @Failure      400      {object}  map[string]string{"error": "string"}
// @Failure      500      {object}  map[string]string{"error": "string"}
// @Router       /post-its/{id}/title [patch]
func (ctrl *Controller) EditTitlePostIt(c *gin.Context) {
	idParam := c.Param("id")

	id, err := uuid.Parse(idParam)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": "invalid uuid",
		})
		return
	}

	var req UpdatePostItTitleRequest

	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": err.Error(),
		})
		return
	}

	err = ctrl.service.EditTitlePostIt(middleware.Principal(c), id, req.Title)
	if err != nil {
		fail(c, err)
		return
	}

	c.Status(http.StatusNoContent)
}

// StylePostIt godoc
// @Summary      Restyle a post-it
// @Description  Editors only. Changes the fields sent (color and border_color from the strands' palette or white, border none|solid|dashed|dotted, border_width thin|normal|thick, text_align left|center|right, vertical_align top|middle|bottom, width 120-1600 and height 60-1200 pixels); an empty value, or 0 for a size, goes back to the default.
// @Tags         post-its
// @Accept       json
// @Param        id       path      string                 true  "Post-It UUID" format(uuid)
// @Param        request  body      models.CardStylePatch  true  "Fields to change"
// @Success      200      {object}  models.CardStyle
// @Failure      400      {object}  map[string]string{"error": "string"}  "invalid_card_style"
// @Failure      404      {object}  map[string]string{"error": "string"}
// @Router       /post-its/{id}/style [patch]
func (ctrl *Controller) StylePostIt(c *gin.Context) {
	id, err := uuid.Parse(c.Param("id"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid uuid"})
		return
	}

	var patch models.CardStylePatch
	if err := c.ShouldBindJSON(&patch); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid_card_style"})
		return
	}

	style, err := ctrl.service.StylePostIt(middleware.Principal(c), id, patch)
	switch {
	case errors.Is(err, srv.ErrInvalidCardStyle):
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid_card_style"})
		return
	case err != nil:
		fail(c, err)
		return
	}

	c.JSON(http.StatusOK, style)
}

// fail answers a refused request: what the plan does not allow as 402 with
// the limit, anything else with the status its error maps to.
func fail(c *gin.Context, err error) {
	if middleware.PlanLimit(c, err) {
		return
	}
	if errors.Is(err, srv.ErrRateLimited) {
		c.JSON(http.StatusTooManyRequests, gin.H{"error": "rate_limited"})
		return
	}
	if code, status := cardFailure(err); code != "" {
		body := gin.H{"error": err.Error(), "code": code}
		var source *infrastructure.SourceStatusError
		if errors.As(err, &source) {
			body["status"] = source.Status
		}
		c.JSON(status, body)
		return
	}
	c.JSON(statusOf(err), gin.H{"error": err.Error()})
}

// cardFailure is why a card could not run, as a code the board turns into
// what to check. The message stays in "error": the MCP server shows it to
// the agent.
func cardFailure(err error) (string, int) {
	var source *infrastructure.SourceStatusError
	switch {
	case errors.As(err, &source):
		return "source_status", http.StatusBadGateway
	case errors.Is(err, infrastructure.ErrSourceTimeout):
		return "source_timeout", http.StatusGatewayTimeout
	case errors.Is(err, infrastructure.ErrSourceUnreachable):
		return "source_unreachable", http.StatusBadGateway
	case errors.Is(err, infrastructure.ErrSourceUnreadable):
		return "source_unreadable", http.StatusBadGateway
	case errors.Is(err, infrastructure.ErrQueryFailed):
		return "query_failed", http.StatusUnprocessableEntity
	case errors.Is(err, srv.ErrCredentialUnavailable):
		return "credential_unavailable", http.StatusForbidden
	case errors.Is(err, srv.ErrSystemSecretMissing):
		return "card_unavailable", http.StatusServiceUnavailable
	}
	return "", 0
}

func statusOf(err error) int {
	switch {
	case errors.Is(err, srv.ErrNotAMember):
		return http.StatusNotFound
	case errors.Is(err, srv.ErrCredentialUnavailable),
		errors.Is(err, infrastructure.ErrForbidden):
		return http.StatusForbidden
	case errors.Is(err, srv.ErrInvalidBinding),
		errors.Is(err, srv.ErrUnknownWellKnown),
		errors.Is(err, srv.ErrInvalidOneOff),
		errors.Is(err, srv.ErrTemplateFixed),
		errors.Is(err, srv.ErrInvalidRate),
		errors.Is(err, models.ErrWellKnownMissingVariable),
		errors.Is(err, models.ErrInvalidParameter),
		errors.Is(err, infrastructure.ErrUnknownCredential):
		return http.StatusBadRequest
	case errors.Is(err, srv.ErrSystemSecretMissing):
		return http.StatusServiceUnavailable
	default:
		return http.StatusInternalServerError
	}
}
