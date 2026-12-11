function endCard(t, illustrate, bannerLines, landscape = false) {
  const fade = sm(25, 25.35, t);
  if (fade <= 0) return;
  g.save();
  g.globalAlpha = fade;
  g.fillStyle = '#090b13'; g.fillRect(0, 0, W, H);
  // Friendship's dark card, moving light streaks, rings and entrance timing.
  for (let i = 0; i < (landscape ? 0 : 14); i++) {
    const x = (i * 41 + 20) % W, y = (t * 200 * (.5 + R(i)) + R(i + 9) * 1200) % 1300 - 150;
    const trail = g.createLinearGradient(0, y, 0, y + 130);
    trail.addColorStop(0, '#090b1300');
    trail.addColorStop(1, i % 3 ? '#ffffff20' : '#ff484840');
    g.fillStyle = trail; g.fillRect(x, y, 3, 130);
  }
  if (!landscape) {
    g.strokeStyle = '#ff484839'; g.lineWidth = 3;
    for (const radius of [125, 189]) {
      g.beginPath(); g.arc(W / 2, 326, radius + 8 * Math.sin(t * 4 + radius), 0, TAU); g.stroke();
    }
  }
  illustrate(t);

  big(STORY.text.headline, landscape ? 271 : 318, 62, '#ffffff', t, 25.25);
  big(STORY.text.warning, landscape ? 332 : 397, 52, RED, t, 26.05, true);

  const tagline = sm(26.8, 27.3, t);
  g.globalAlpha = fade * tagline;
  g.fillStyle = '#e6e8ee'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = 'italic 700 24px system-ui,sans-serif';
  wrap(STORY.text.tagline, 430).forEach((line, i) =>
    g.fillText(line, W / 2, (landscape ? 387 : 477) + 31 * i + 14 * (1 - tagline)));

  const reveal = pop(t, 27.5);
  if (reveal > 0) {
    g.save();
    g.translate(W / 2, landscape ? 441 : 624); g.scale(reveal, reveal);
    g.globalAlpha = fade * cl(reveal, 0, 1);
    const halfHeight = landscape ? 23 : 53;
    fr(-231, -halfHeight, 462, halfHeight * 2, 10, '#ffd400');
    g.save();
    rr(-231, -halfHeight, 462, halfHeight * 2, 10); g.clip();
    g.fillStyle = '#111';
    for (const y of [-halfHeight, halfHeight - 8]) {
      for (let x = -249; x < 260; x += 30) {
        g.beginPath();
        g.moveTo(x, y); g.lineTo(x + 16, y); g.lineTo(x + 4, y + 8);
        g.lineTo(x - 12, y + 8); g.closePath(); g.fill();
      }
    }
    g.restore();
    g.fillStyle = '#111';
    const lines = bannerLines ?? STORY.text.banner.split(/(?<=\.)\s+/);
    lines.forEach((line, i) => {
      fit(line, 400, landscape ? 24 : 36);
      g.fillText(line, 0, (i - (lines.length - 1) / 2) * 36);
    });
    g.restore();
  }
  g.globalAlpha = fade * sm(28.15, 28.7, t);
  g.font = '700 16px system-ui,sans-serif'; g.fillStyle = '#c7ccdb';
  g.fillText(STORY.text.hashtags, W / 2, landscape ? 493 : 778);
  g.restore();
}
