const WIDTH = 1080;
const HEIGHT = 1350;
const MARGIN = 90;
const FONT = '-apple-system, "Segoe UI", Roboto, sans-serif';

/** Offers the summary as an image through the share menu, or saves it where there is none. */
export async function shareCard(title: string, facts: [string, string][], fileName: string) {
  const blob = await draw(title, facts);
  const file = new File([blob], fileName, { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
    } catch (error) {
      // Closing the menu is not a problem.
      if (!(error instanceof DOMException && error.name === 'AbortError')) throw error;
    }
    return;
  }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}

function draw(title: string, facts: [string, string][]): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas is not available');

  const background = context.createLinearGradient(0, 0, WIDTH, HEIGHT);
  background.addColorStop(0, '#003f45');
  background.addColorStop(1, '#00171a');
  context.fillStyle = background;
  context.fillRect(0, 0, WIDTH, HEIGHT);

  const text = (value: string, y: number, size: number, weight: number, color: string) => {
    context.fillStyle = color;
    // Long names of exercises are made smaller instead of being cut off.
    for (let fitted = size; ; fitted -= 4) {
      context.font = `${weight} ${fitted}px ${FONT}`;
      if (fitted <= 24 || context.measureText(value).width <= WIDTH - 2 * MARGIN) break;
    }
    context.fillText(value, MARGIN, y);
  };
  text(title, 190, 88, 700, '#ffffff');
  facts.forEach(([label, value], index) => {
    const y = 310 + index * 160;
    text(label, y, 36, 400, '#b5cfd1');
    text(value, y + 68, 64, 700, '#ffffff');
  });
  text('Fit-Track', HEIGHT - 60, 36, 600, '#2ec4cc');

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('The image could not be created'));
    }, 'image/png');
  });
}
