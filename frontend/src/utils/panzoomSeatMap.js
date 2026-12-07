let nextPanzoomId = 0;

class CustomSVGPanZoom {
  constructor(svg, layer, options = {}) {
    this.eventNamespace = `.panzoom${++nextPanzoomId}`;
    this.destroyed = false;
    this.timers = new Set();
    this.transformFrame = null;
    this.zoomFrame = null;
    this.$hint = null;
    this.$svg = $(svg);
    this.$layer = $(layer);
    this.svg = this.$svg[0];
    this.layer = this.$layer[0];

    this.scale = 1;
    this.panX = 0;
    this.panY = 0;
    this.isPanning = false;
    this.isZooming = false;
    this.lastTouchDistance = null;

    this.minZoom = options.minZoom || 0.5;
    this.maxZoom = options.maxZoom || 3;
    this.zoomSensitivity = options.zoomSensitivity || 0.1;
    this.minZoomRelativeToFit =
      options.minZoomRelativeToFit !== undefined
        ? options.minZoomRelativeToFit
        : 0.85;

    this.dragStart = { x: 0, y: 0 };
    this.panStart = { x: 0, y: 0 };

    this.pendingUpdate = false;
    this.lastWheelTime = 0;
    this.wheelThrottle = 16;

    this.viewBox = this._getViewBox();
    this.containerSize = this._getContainerSize();
    this.contentSize = this._getContentSize();

    this.boundStopPropagation = event => event.stopPropagation();
    this.boundHandleWheel = this._handleWheel.bind(this);
    this.boundHandleTouchStart = this._handleTouchStart.bind(this);
    this.boundHandleTouchMove = this._handleTouchMove.bind(this);
    this.boundHandleTouchEnd = this._handleTouchEnd.bind(this);

    this.$layer.css({
      transformOrigin: "0 0",
      transformBox: "fill-box",
      pointerEvents: "all",
      willChange: "transform",
    });

    this._attachEventListeners();
    this._updateTransform();
  }

  _getViewBox() {
    const viewBoxAttr = this.$svg.attr("viewBox");
    if (viewBoxAttr) {
      const [x, y, width, height] = viewBoxAttr.split(" ").map(Number);
      return { x, y, width, height };
    }
    const rect = this.svg.getBoundingClientRect();
    return { x: 0, y: 0, width: rect.width, height: rect.height };
  }

  _getContainerSize() {
    const rect = this.svg.getBoundingClientRect();
    return { width: rect.width, height: rect.height };
  }

  _getContentSize() {
    try {
      const box = this.layer.getBBox();
      const width = Math.max(1, box.width);
      const height = Math.max(1, box.height);
      return { width, height };
    } catch (e) {
      return { width: this.viewBox.width, height: this.viewBox.height };
    }
  }

  _attachEventListeners() {
    this.svg.addEventListener("wheel", this.boundHandleWheel, {
      passive: false,
    });
    this.$svg.on(`mousedown${this.eventNamespace}`, (e) => this._handleMouseDown(e));
    this.svg.addEventListener("touchstart", this.boundHandleTouchStart, {
      passive: true,
    });
    this.svg.addEventListener("touchmove", this.boundHandleTouchMove, {
      passive: true,
    });
    this.svg.addEventListener("touchend", this.boundHandleTouchEnd, {
      passive: true,
    });
    for (const event of ["wheel", "touchstart", "touchmove"]) {
      this.svg.addEventListener(event, this.boundStopPropagation, { passive: true });
    }
  }

  _handleWheel(e) {
    e.preventDefault();

    const now = performance.now();
    if (now - this.lastWheelTime < this.wheelThrottle) {
      return;
    }
    this.lastWheelTime = now;

    const rect = this.svg.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;

    const delta = -e.deltaY;
    const scaleFactor =
      delta > 0 ? 1 + this.zoomSensitivity : 1 - this.zoomSensitivity;

    this._zoomAtPoint(mouseX, mouseY, scaleFactor);
  }

  _handleMouseDown(e) {
    if ($(e.target).closest(".seat, .interactive-seat, .stage").length) {
      this.isPanning = false;
      return;
    }

    this.dragStart = { x: e.clientX, y: e.clientY };
    this.panStart = { x: this.panX, y: this.panY };
    this.isPanCandidate = true;
    this.isPanning = false;

    this.$layer.css("transition", "none");

    $(document)
      .off(`mousemove${this.eventNamespace} mouseup${this.eventNamespace}`)
      .on(`mousemove${this.eventNamespace}`, (e) => this._handleMouseMove(e))
      .on(`mouseup${this.eventNamespace}`, (e) => this._handleMouseUp(e));
  }

  _handleMouseMove(e) {
    if (this.isPanCandidate && !this.isPanning) {
      const dx = e.clientX - this.dragStart.x;
      const dy = e.clientY - this.dragStart.y;
      const distance = Math.sqrt(dx * dx + dy * dy);
      if (distance > 5) {
        this.isPanning = true;
        this.isPanCandidate = false;
      }
    }

    if (!this.isPanning) {return;}

    const dx = e.clientX - this.dragStart.x;
    const dy = e.clientY - this.dragStart.y;

    this.panX = this.panStart.x + dx;
    this.panY = this.panStart.y + dy;

    this._clampPan();
    this._updateTransform();
  }

  _handleMouseUp() {
    this.isPanning = false;
    this.isPanCandidate = false;
    this.$layer.css("transition", "none");

    $(document).off(`mousemove${this.eventNamespace} mouseup${this.eventNamespace}`);
  }

  _handleTouchStart(e) {
    if (e.touches.length === 1) {
      if ($(e.target).closest(".seat, .interactive-seat").length) {
        return;
      }
      this.isPanning = true;
      this.dragStart = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      this.panStart = { x: this.panX, y: this.panY };
      this.$layer.css("transition", "none");
    } else if (e.touches.length === 2) {
      this.isPanning = false;
      const distance = this._getTouchDistance(e.touches[0], e.touches[1]);
      this.lastTouchDistance = distance;
      this.$layer.css("transition", "none");
    }
  }

  _handleTouchMove(e) {
    if (e.touches.length === 1 && this.isPanning) {
      const dx = e.touches[0].clientX - this.dragStart.x;
      const dy = e.touches[0].clientY - this.dragStart.y;

      this.panX = this.panStart.x + dx;
      this.panY = this.panStart.y + dy;

      this._clampPan();
      this._updateTransform();
    } else if (e.touches.length === 2 && this.lastTouchDistance !== null) {
      const distance = this._getTouchDistance(e.touches[0], e.touches[1]);
      const scaleFactor = distance / this.lastTouchDistance;

      const rect = this.svg.getBoundingClientRect();
      const midX =
        (e.touches[0].clientX + e.touches[1].clientX) / 2 - rect.left;
      const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2 - rect.top;

      this._zoomAtPoint(midX, midY, scaleFactor);
      this.lastTouchDistance = distance;
    }
  }

  _handleTouchEnd(e) {
    if (e.touches.length < 2) {
      this.lastTouchDistance = null;
    }
    if (e.touches.length === 0) {
      this.isPanning = false;
      this.$layer.css("transition", "none");
    }
  }

  _getTouchDistance(touch1, touch2) {
    const dx = touch2.clientX - touch1.clientX;
    const dy = touch2.clientY - touch1.clientY;
    return Math.sqrt(dx * dx + dy * dy);
  }

  _zoomAtPoint(x, y, scaleFactor) {
    const calculatedScale = this.scale * scaleFactor;
    const dynamicMinZoom = this._calculateDynamicMinZoom();

    const newScale = Math.max(
      dynamicMinZoom,
      Math.min(this.maxZoom, calculatedScale)
    );

    if (Math.abs(newScale - this.scale) < 0.001) {return;}

    const scaleChange = newScale / this.scale;
    const offsetX = x - this.panX;
    const offsetY = y - this.panY;

    this.panX = x - offsetX * scaleChange;
    this.panY = y - offsetY * scaleChange;
    this.scale = newScale;

    this._clampPan();
    this._updateTransform();
  }

  _calculateDynamicMinZoom() {
    const { width, height } = this.containerSize;
    const content = this.contentSize || this._getContentSize();
    const scaleX = width / content.width;
    const scaleY = height / content.height;

    const fitScale = Math.min(scaleX, scaleY);

    const absoluteMinZoom = this.minZoom;
    const dynamicMinZoom = Math.max(
      absoluteMinZoom,
      fitScale * this.minZoomRelativeToFit
    );

    return Math.min(dynamicMinZoom, 1.0);
  }

  _clampPan() {
    this.containerSize = this._getContainerSize();

    const margin = 50;
    const minVisibleRatio = 0.2;

    const content = this.contentSize || this._getContentSize();
    const scaledWidth = content.width * this.scale;
    const scaledHeight = content.height * this.scale;
    const { width, height } = this.containerSize;

    let leftLimit, rightLimit, topLimit, bottomLimit;

    if (scaledWidth > width) {
      leftLimit = -(scaledWidth - width) - margin;
      rightLimit = margin;
    } else {
      const minVisible = scaledWidth * minVisibleRatio;
      leftLimit = minVisible - scaledWidth;
      rightLimit = width - minVisible;
    }

    if (scaledHeight > height) {
      topLimit = -(scaledHeight - height) - margin;
      bottomLimit = margin;
    } else {
      const minVisible = scaledHeight * minVisibleRatio;
      topLimit = minVisible - scaledHeight;
      bottomLimit = height - minVisible;
    }

    this.panX = Math.max(leftLimit, Math.min(rightLimit, this.panX));
    this.panY = Math.max(topLimit, Math.min(bottomLimit, this.panY));
  }

  _updateTransform(immediate = false) {
    if (this.destroyed) {return;}
    if (immediate) {
      if (this.transformFrame !== null) {cancelAnimationFrame(this.transformFrame);}
      this.transformFrame = null;
      const t = `translate(${this.panX}, ${this.panY}) scale(${this.scale})`;
      this.layer.setAttribute("transform", t);
      this.pendingUpdate = false;
      return;
    }

    if (this.pendingUpdate) {return;}

    this.pendingUpdate = true;
    this.transformFrame = requestAnimationFrame(() => {
      this.transformFrame = null;
      if (this.destroyed) {return;}
      const t = `translate(${this.panX}, ${this.panY}) scale(${this.scale})`;
      this.layer.setAttribute("transform", t);
      this.pendingUpdate = false;
    });
  }

  _animateZoom(targetScale, duration = 150) {
    if (this.destroyed) {return;}
    if (this.zoomFrame !== null) {cancelAnimationFrame(this.zoomFrame);}
    this.isZooming = true;

    this.containerSize = this._getContainerSize();
    const dynamicMinZoom = this._calculateDynamicMinZoom();
    const newScale = Math.max(
      dynamicMinZoom,
      Math.min(this.maxZoom, targetScale)
    );

    const rect = this.svg.getBoundingClientRect();
    const centerX = rect.width / 2;
    const centerY = rect.height / 2;

    const scaleChange = newScale / this.scale;

    const endPanX = centerX - (centerX - this.panX) * scaleChange;
    const endPanY = centerY - (centerY - this.panY) * scaleChange;
    const startPanX = this.panX;
    const startPanY = this.panY;
    const startScale = this.scale;

    const start = performance.now();
    const ease = (t) => 1 - Math.pow(1 - t, 3);

    const step = (now) => {
      this.zoomFrame = null;
      if (this.destroyed) {return;}
      const t = Math.min(1, (now - start) / duration);
      const k = ease(t);
      this.scale = startScale + (newScale - startScale) * k;
      this.panX = startPanX + (endPanX - startPanX) * k;
      this.panY = startPanY + (endPanY - startPanY) * k;
      this._clampPan();
      this._updateTransform(true);
      if (t < 1) {
        this.zoomFrame = requestAnimationFrame(step);
      } else {
        this.isZooming = false;
      }
    };
    this.zoomFrame = requestAnimationFrame(step);
  }

  smoothZoom(x, y, scaleBy) {
    const newScale = this.scale * scaleBy;
    this._animateZoom(newScale);
  }

  zoomTo(x, y, newScale) {
    this._animateZoom(newScale);
  }

  zoomIn() {
    this._animateZoom(this.scale * 1.1);
  }

  zoomOut() {
    this._animateZoom(this.scale * 0.9);
  }

  resetZoom() {
    this._animateZoom(1);
  }

  resetPan() {
    this.panX = 0;
    this.panY = 0;
    this._clampPan();
    this._updateTransform();
  }

  moveTo(x, y) {
    this.panX = x;
    this.panY = y;
    this._clampPan();
    this._updateTransform();
  }

  panBy(delta) {
    this.panX += delta.x || 0;
    this.panY += delta.y || 0;
    this._clampPan();
    this._updateTransform();
  }

  panUp(amount = 50) {
    this.panBy({ x: 0, y: amount });
  }

  panDown(amount = 50) {
    this.panBy({ x: 0, y: -amount });
  }

  panLeft(amount = 50) {
    this.panBy({ x: amount, y: 0 });
  }

  panRight(amount = 50) {
    this.panBy({ x: -amount, y: 0 });
  }

  center() {
    this.containerSize = this._getContainerSize();
    this.contentSize = this._getContentSize();
    const { width, height } = this.containerSize;
    const scaledWidth = this.contentSize.width * this.scale;
    const scaledHeight = this.contentSize.height * this.scale;

    this.panX = (width - scaledWidth) / 2;
    this.panY = (height - scaledHeight) / 2;

    this._updateTransform();
  }

  fit() {
    this.containerSize = this._getContainerSize();
    this.contentSize = this._getContentSize();
    const { width, height } = this.containerSize;
    const scaleX = width / this.contentSize.width;
    const scaleY = height / this.contentSize.height;
    const newScale = Math.min(scaleX, scaleY, this.maxZoom);

    this.scale = Math.max(this.minZoom, newScale);
    this.center();
  }

  resize() {
    this.containerSize = this._getContainerSize();
    this.contentSize = this._getContentSize();
    this._clampPan();
    this._updateTransform();
  }

  schedule(callback, delay) {
    if (this.destroyed) {return null;}
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      if (!this.destroyed) {callback();}
    }, delay);
    this.timers.add(timer);
    return timer;
  }

  destroy() {
    if (this.destroyed) {return;}
    this.destroyed = true;
    for (const timer of this.timers) {clearTimeout(timer);}
    this.timers.clear();
    if (this.transformFrame !== null) {cancelAnimationFrame(this.transformFrame);}
    if (this.zoomFrame !== null) {cancelAnimationFrame(this.zoomFrame);}
    this.transformFrame = null;
    this.zoomFrame = null;
    this.pendingUpdate = false;
    this.isZooming = false;
    this.isPanning = false;
    this.isPanCandidate = false;
    this.$hint?.remove();
    this.$hint = null;
    this.svg.removeEventListener("wheel", this.boundHandleWheel);
    this.svg.removeEventListener("touchstart", this.boundHandleTouchStart);
    this.svg.removeEventListener("touchmove", this.boundHandleTouchMove);
    this.svg.removeEventListener("touchend", this.boundHandleTouchEnd);
    this.$svg.off(this.eventNamespace);
    $(document).off(this.eventNamespace);
    for (const event of ["wheel", "touchstart", "touchmove"]) {
      this.svg.removeEventListener(event, this.boundStopPropagation);
    }

    if (this.$layer && this.$layer.length) {
      this.$layer.css("willChange", "auto");
    }
  }
}

export function initSeatMapPanzoom(containerSelector = "#seatMap") {
  const $container = $(containerSelector);
  if (!$container.length) {
    const $fallback = $("#seatMapContainer");
    if (!$fallback.length) {
      return null;
    }
  }

  const $svg = $container.length ? $container.find("svg").first() : $("#seatMapContainer svg").first();
  if (!$svg.length) {
    return null;
  }

  let $layer = $svg.find("#content-layer");
  if (!$layer.length) {
    $layer = $svg.find("#seats-layer");
    if (!$layer.length) {
      $layer = $svg.find("g").first();
      if (!$layer.length) {
        return null;
      }
    }
  }

  const instance = new CustomSVGPanZoom($svg[0], $layer[0], {
    minZoom: 0.5,
    maxZoom: 3,
    zoomSensitivity: 0.1,
  });

  $(document).on(`keydown${instance.eventNamespace}`, (e) => {
    const $activeEl = $(document.activeElement);
    if (
      !$svg[0].contains(document.activeElement) &&
      $activeEl.prop("tagName") !== "BODY"
    ) {
      return;
    }

    const panStep = 50;
    let handled = false;

    switch (e.key) {
      case "ArrowUp":
      case "Up":
      case "w":
      case "W":
        instance.panBy({ x: 0, y: panStep });
        handled = true;
        break;
      case "ArrowDown":
      case "Down":
      case "s":
      case "S":
        instance.panBy({ x: 0, y: -panStep });
        handled = true;
        break;
      case "ArrowLeft":
      case "Left":
      case "a":
      case "A":
        instance.panBy({ x: panStep, y: 0 });
        handled = true;
        break;
      case "ArrowRight":
      case "Right":
      case "d":
      case "D":
        instance.panBy({ x: -panStep, y: 0 });
        handled = true;
        break;
    }

    if (handled) {
      e.preventDefault();
      e.stopPropagation();
    }
  });

  instance.schedule(() => {
    instance.resize();
    instance.fit();
  }, 100);

  const isTouchDevice =
    "ontouchstart" in window || navigator.maxTouchPoints > 0;

  if (isTouchDevice) {
    const $hint = instance.$hint = $("<div></div>")
      .addClass(
        "fixed bottom-20 left-1/2 -translate-x-1/2 bg-gray-900 text-white text-xs px-4 py-2 rounded-full shadow-lg z-50 pointer-events-none"
      )
      .text("Pinch to zoom, drag to pan")
      .css("opacity", "0.9")
      .appendTo("body");

    instance.schedule(() => {
      $hint.css("transition", "opacity 0.5s").css("opacity", "0");
      instance.schedule(() => { $hint.remove(); instance.$hint = null; }, 500);
    }, 3000);
  }

  return {
    smoothZoom: function (x, y, scaleBy) {
      instance.smoothZoom(x, y, scaleBy);
    },
    zoomTo: function (x, y, newScale) {
      instance.zoomTo(x, y, newScale);
    },
    zoomIn: function () {
      instance.zoomIn();
    },
    zoomOut: function () {
      instance.zoomOut();
    },
    resetZoom: function () {
      instance.resetZoom();
    },
    resetPan: function () {
      instance.resetPan();
    },
    moveTo: function (x, y) {
      instance.moveTo(x, y);
    },
    panBy: function (delta) {
      instance.panBy(delta);
    },
    panUp: function (amount = 50) {
      instance.panUp(amount);
    },
    panDown: function (amount = 50) {
      instance.panDown(amount);
    },
    panLeft: function (amount = 50) {
      instance.panLeft(amount);
    },
    panRight: function (amount = 50) {
      instance.panRight(amount);
    },
    _center: function () {
      instance.center();
    },
    _fit: function () {
      instance.fit();
    },
    _clamp: function () {
      instance.resize();
    },
    resize: function () {
      instance.resize();
    },
    updateBBox: function () { },
    isPanning: function () {
      return instance.isPanning;
    },
    dispose: function () {
      instance.destroy();
    },
    getInstance: function () {
      return instance;
    },
  };
}
