(() => {
  const canvas = document.getElementById("terrain");
  const ctx = canvas.getContext("2d");
  const ink = "#171717";

  function shape(d, fill, stroke = ink, width = 2.5) {
    const path = new Path2D(d);
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill(path);
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = width;
      ctx.stroke(path);
    }
  }

  function dot(x, y, radius, color = ink) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, 2 * Math.PI);
    ctx.fill();
  }

  function flag(x, facing, size) {
    ctx.save();
    ctx.translate(x, 0);
    ctx.scale(facing * size, size);
    shape("M0 0V-83", null, ink, 3.5);
    dot(0, -85, 4.5);
    shape("M0-78 C19-92 36-62 59-77 V-39 C37-22 20-53 0-39Z",
      facing === 1 ? "#eee" : ink, ink, 3);
    ctx.translate(28, -58);
    if (facing === 1) {
      shape("M-8 8 Q-18-6 0-9 Q8-10 12-14 Q15 12-4 10 L5-4Z", ink, null);
      shape("M-13 13 L-3 3", null, ink, 3);
    } else {
      shape("M-9 4 Q0-10 9 4 Q14 13 4 11 Q0 9-4 11 Q-14 13-9 4", "white", null);
      dot(-10, -4, 3, "white");
      dot(-4, -9, 3.2, "white");
      dot(4, -9, 3.2, "white");
      dot(10, -4, 3, "white");
    }
    ctx.restore();
  }

  function grass(x, size, facing) {
    ctx.save();
    ctx.translate(x, -1);
    ctx.scale(facing * size, size);
    shape("M-9 0 Q-10-7-16-12 Q-7-12-3-5 Q-4-14 0-21 Q5-15 4-6 Q8-12 17-11 Q11-6 10 0",
      "#d8d8d8", ink, 2.4);
    ctx.restore();
  }

  function stone(x, size) {
    ctx.save();
    ctx.translate(x, -1);
    ctx.scale(size, size);
    shape("M-12 0Q-10-9-3-9Q1-12 6-8Q10-6 13 0Z", "#e5e5e5");
    ctx.restore();
  }

  function draw() {
    const { width, height } = canvas.getBoundingClientRect();
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    ctx.scale(ratio, ratio);
    ctx.translate(0, height - 32);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    const size = Math.min(width / 1200, (height - 35) / 90, 1.42);
    const flagSize = Math.max(.54, size);
    const inset = Math.min(.048 * width, 100);
    flag(inset, 1, flagSize);
    flag(width - inset, -1, flagSize);

    const detail = Math.max(.55, size);
    grass(inset - 10 * detail, .97 * detail, 1);
    stone(inset + 10 * detail, .8 * detail);
    stone(width - inset - 9 * detail, .96 * detail);
    grass(width - inset + 10 * detail, .82 * detail, -1);
    const clusters = [[.16, .58], [.31, .88], [.61, .62], [.795, .85]];
    for (const [location, scale] of clusters) {
      if (width < 600 && scale < .65) continue;
      const x = location * width;
      grass(x, scale * detail, location < .5 ? -1 : 1);
    }
    for (const fraction of [.219, .424, .552, .728, .882]) {
      const x = fraction * width;
      stone(x, detail * (fraction === .424 ? .75 : .49));
      dot(x + 13 * detail, -2 * detail, 2 * detail);
    }
    // Short strokes under the ground line, with space between clusters.
    for (let i = 0; i < width / 140; i++) {
      const x = (i + .15) * 140;
      const y = 8 + 4 * (i % 3);
      shape(`M${x} ${y}h${12 + (i % 4) * 6} m9 0h4`, null, "#a5a5a5", 2.4);
      if (i % 2 === 0) shape(`M${x + 38} ${y + 10}h12`, null, "#c2c2c2", 2);
    }
    ctx.fillStyle = ink;
    ctx.fillRect(0, -2, width, width < 700 ? 3 : 4);
  }

  new ResizeObserver(draw).observe(canvas);
})();
