

export const bookingZoomMethods = {
  updateZoom(newScale, tx = this._zoom.tx, ty = this._zoom.ty) {
    const clamped = Math.max(0.6, Math.min(3, newScale));
    this._zoom = { scale: clamped, tx, ty };
    this.applyZoomTransform();
  },

  applyZoomTransform() {
    const g = document.querySelector("#seatMap svg #seats-layer");
    if (!g) {return;}
    const { scale, tx, ty } = this._zoom;
    g.setAttribute("transform", `translate(${tx},${ty}) scale(${scale})`);
  },

};
