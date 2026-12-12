export function landscape(canvas) {
  const ctx = canvas.getContext("2d");
  ctx.scale(2, 2);
  const sky = ctx.createLinearGradient(60, 125, 330, 0);
  sky.addColorStop(0, "#10554e");
  sky.addColorStop(0.58, "#20766b");
  sky.addColorStop(1, "#8abda0");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 360, 153);
  const glow = ctx.createRadialGradient(291, 40, 14, 291, 40, 78);
  glow.addColorStop(0, "#ffdd986b");
  glow.addColorStop(1, "#fbdb8c00");
  ctx.fillStyle = glow;
  ctx.fillRect(180, 0, 180, 110);
  ctx.fillStyle = "#ffe6a9";
  ctx.beginPath();
  ctx.arc(292, 40, 17, 0, Math.PI * 2);
  ctx.fill();
  let key = 37;
  const rand = () => {
    key = (key * 16807) % 2147483647;
    return key / 2147483647;
  };
  function hill(points, color, trees) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(points[0][0], 153);
    for (let i = 1; i < points.length; i++) {
      const [x, y] = points[i - 1],
        [xx, yy] = points[i];
      for (let j = x; j < xx; j++) {
        const u = (j - x) / (xx - x),
          h = y + (yy - y) * (0.5 - 0.5 * Math.cos(Math.PI * u)) + rand() * 1.4;
        ctx.lineTo(j, h);
        if (trees && rand() > 0.74) {
          const t = rand() * trees;
          ctx.lineTo(j + 1, h - t);
          ctx.lineTo(j + 2, h);
        }
      }
    }
    ctx.lineTo(360, 153);
    ctx.fill();
  }
  hill(
    [
      [110, 106],
      [189, 68],
      [227, 48],
      [244, 54],
      [260, 51],
      [289, 61],
      [320, 43],
      [350, 37],
      [361, 41],
    ],
    "#79ad91",
    0,
  );
  hill(
    [
      [100, 88],
      [176, 64],
      [203, 60],
      [231, 66],
      [246, 63],
      [284, 76],
      [337, 51],
      [361, 48],
    ],
    "#4b927f",
    2,
  );
  hill(
    [
      [100, 86],
      [162, 71],
      [191, 68],
      [223, 77],
      [237, 76],
      [279, 86],
      [313, 72],
      [344, 63],
      [361, 64],
    ],
    "#287864",
    4,
  );
  hill(
    [
      [80, 93],
      [170, 82],
      [196, 85],
      [228, 91],
      [272, 95],
      [324, 83],
      [361, 71],
    ],
    "#125c53",
    8,
  );
  ctx.strokeStyle = "#194f47";
  ctx.lineWidth = 1.2;
  ctx.lineCap = "round";
  for (const [x, y, w] of [
    [233, 29, 4],
    [248, 23, 5],
    [258, 33, 3],
  ]) {
    ctx.beginPath();
    ctx.moveTo(x - w, y - 1);
    ctx.quadraticCurveTo(x - 1, y - 1, x, y + 1);
    ctx.quadraticCurveTo(x + 1, y - 2, x + w, y - 2);
    ctx.stroke();
  }
  const veil = ctx.createLinearGradient(100, 0, 254, 0);
  veil.addColorStop(0, "#135e54");
  veil.addColorStop(1, "#135e5400");
  ctx.fillStyle = veil;
  ctx.fillRect(0, 0, 360, 153);
  const base = ctx.createLinearGradient(0, 60, 0, 106);
  base.addColorStop(0, "#10564d00");
  base.addColorStop(1, "#10564d");
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 360, 153);
  for (let i = 0; i < 16000; i++) {
    ctx.fillStyle = rand() > 0.5 ? "#ffffff0a" : "#001a160a";
    ctx.fillRect(rand() * 360, rand() * 153, 0.75, 0.75);
  }
}
