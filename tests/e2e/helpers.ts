import type { Page } from '@playwright/test';

/** Turns pad coordinates into pixels on the page. The drawing space is a 1000 x 1000 square inside the round dish. */
export async function padPoint(page: Page) {
  const m = await page.getByTestId('pad').evaluate((el) => {
    const { a, d, e, f } = (el as unknown as SVGSVGElement).getScreenCTM()!;
    return { a, d, e, f };
  });
  return (x: number, y: number): [number, number] => [m.a * x + m.e, m.d * y + m.f];
}

/** Pointer helpers that address the pad in its own 0..1000 coordinate space. Switches to the pen unless told otherwise. */
export async function padTools(page: Page, tool: 'Pen' | 'Scribble' = 'Pen') {
  await page.getByRole('button', { name: tool, exact: true }).click();
  await page.getByTestId('pad').evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  const at = await padPoint(page);
  return {
    at,
    async click(x: number, y: number, modifiers: ('Alt' | 'Shift')[] = []) {
      for (const m of modifiers) await page.keyboard.down(m);
      await page.mouse.click(...at(x, y));
      for (const m of modifiers) await page.keyboard.up(m);
    },
    async drag(from: [number, number], to: [number, number]) {
      const [a, b] = at(...from);
      const [c, d] = at(...to);
      await page.mouse.move(a, b);
      await page.mouse.down();
      for (let i = 1; i <= 4; i++) await page.mouse.move(a + ((c - a) * i) / 4, b + ((d - b) * i) / 4);
      await page.mouse.up();
    },
    async scribble(path: (t: number) => [number, number], steps = 60) {
      await page.mouse.move(...at(...path(0)));
      await page.mouse.down();
      for (let i = 1; i <= steps; i++) await page.mouse.move(...at(...path(i / steps)));
      await page.mouse.up();
    },
  };
}

/** Feral 0: letters that only measure the drawing. */
export const tame = (page: Page) => page.evaluate(() => window.vonts.setFeral(0));

/** Draws an "n": a stem, then an arch that ends on the baseline. */
export async function drawN(page: Page) {
  const pad = await padTools(page);
  await pad.click(380, 260);
  await pad.click(380, 760);
  await page.keyboard.press('Enter');
  await pad.click(380, 400);
  await pad.drag([500, 260], [560, 260]);
  await pad.click(620, 400);
  await pad.click(620, 760);
  await page.keyboard.press('Enter');
}

export const generatedCount = (page: Page) => page.evaluate(() => Number(document.body.dataset.generated ?? 0));
