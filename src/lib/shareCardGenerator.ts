// 📸 HTML5 Canvas WhatsApp Match Scorecard Generator
// Generates high-resolution 1200x630 graphics for instant social media sharing.

export type ShareCardData = {
  villageName: string;
  gameTitle: string;
  gameType: string;
  venue: string;
  status: string;
  teamA: { name: string; score: string | number; color: string };
  teamB?: { name: string; score: string | number; color: string };
  mvp?: string;
  matchLead?: string;
};

export async function generateMatchShareCard(data: ShareCardData): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 630;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas context unavailable');

  // Background Gradient
  const grad = ctx.createLinearGradient(0, 0, 1200, 630);
  grad.addColorStop(0, '#0a0604');
  grad.addColorStop(0.5, '#1e1005');
  grad.addColorStop(1, '#0b0f19');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1200, 630);

  // Outer Border & Glow
  ctx.strokeStyle = 'rgba(249, 115, 22, 0.4)';
  ctx.lineWidth = 8;
  ctx.strokeRect(16, 16, 1168, 598);

  // Top Header Banner
  ctx.fillStyle = '#f97316';
  ctx.beginPath();
  ctx.roundRect(40, 40, 180, 36, 18);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 16px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('🔴 LIVE MATCH CARD', 130, 63);

  // Village & Game Title
  ctx.textAlign = 'left';
  ctx.fillStyle = '#fdba74';
  ctx.font = '800 20px Inter, system-ui, sans-serif';
  ctx.fillText(data.villageName.toUpperCase(), 240, 62);

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 46px Inter, system-ui, sans-serif';
  ctx.fillText(data.gameTitle, 40, 130);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '700 20px Inter, system-ui, sans-serif';
  ctx.fillText(`📍 ${data.venue || 'Village Ground'} · ${data.gameType.toUpperCase()}`, 40, 165);

  // Scoreboard Container
  ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(40, 200, 1120, 310, 24);
  ctx.fill();
  ctx.stroke();

  if (data.teamB) {
    // Two Teams Layout
    // Team A Card
    ctx.fillStyle = `${data.teamA.color}22`;
    ctx.strokeStyle = data.teamA.color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(70, 230, 460, 250, 20);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = data.teamA.color;
    ctx.font = '900 28px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(data.teamA.name.toUpperCase(), 300, 280);

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 100px Inter, system-ui, sans-serif';
    ctx.fillText(String(data.teamA.score), 300, 390);

    // VS Badge
    ctx.fillStyle = '#f97316';
    ctx.font = '900 32px Inter, system-ui, sans-serif';
    ctx.fillText('VS', 600, 365);

    // Team B Card
    ctx.fillStyle = `${data.teamB.color}22`;
    ctx.strokeStyle = data.teamB.color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(670, 230, 460, 250, 20);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = data.teamB.color;
    ctx.font = '900 28px Inter, system-ui, sans-serif';
    ctx.fillText(data.teamB.name.toUpperCase(), 900, 280);

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 100px Inter, system-ui, sans-serif';
    ctx.fillText(String(data.teamB.score), 900, 390);
  } else {
    // Single Team Layout
    ctx.fillStyle = data.teamA.color;
    ctx.font = '900 36px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(data.teamA.name.toUpperCase(), 600, 280);

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 120px Inter, system-ui, sans-serif';
    ctx.fillText(String(data.teamA.score), 600, 410);
  }

  // Bottom Footer
  ctx.textAlign = 'left';
  ctx.fillStyle = '#fde047';
  ctx.font = '800 22px Inter, system-ui, sans-serif';
  if (data.matchLead) {
    ctx.fillText(`🏆 ${data.matchLead}`, 40, 560);
  } else if (data.mvp) {
    ctx.fillText(`⭐ MVP: ${data.mvp}`, 40, 560);
  }

  ctx.textAlign = 'right';
  ctx.fillStyle = '#64748b';
  ctx.font = '700 18px Inter, system-ui, sans-serif';
  ctx.fillText(`Powered by Village Connect Hub · ${new Date().toLocaleDateString('en-IN')}`, 1160, 560);

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Failed to generate image blob'));
    }, 'image/png');
  });
}
