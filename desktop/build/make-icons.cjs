/**
 * 把 assets/app-icon.svg 渲染成桌面外壳要用的 PNG / ICO，
 * 并同步一份 SVG 到 web/public/icon.svg 作为网页 favicon。
 *
 * 跑法（走 launch.mjs 就不用管 ELECTRON_RUN_AS_NODE / 沙箱那两个坑）：
 *   pnpm icons
 *
 * 用 Electron 自带的 Chromium 光栅化，跟浏览器里看到的字形完全一致，
 * 不额外引 sharp / resvg 之类的依赖。所有尺寸在同一个页面里用 canvas 缩放，
 * 只开一个窗口、只截一次，比每档尺寸新建窗口稳（小窗口连续销毁时 loadFile 会甩 ERR_FAILED）。
 * ICO 内嵌 PNG（Vista 起支持），省掉手写 BMP 调色板 / 掩码那套。
 */
const { app, BrowserWindow } = require('electron');
const { readFileSync, writeFileSync, copyFileSync, mkdirSync } = require('node:fs');
const { join, dirname } = require('node:path');

const root = dirname(dirname(__dirname));
const outDir = __dirname;
const iconSource = join(root, 'assets', 'app-icon.svg');
const svg = readFileSync(iconSource, 'utf8');

/** 渲染用临时目录：跟主程序一样放仓库里，别碰 %APPDATA%（那里可能不让写）。 */
const tmpDir = join(root, '.data', 'electron-icons');

/** ICO 里放的尺寸；512 单独出 PNG 给窗口图标用。 */
const ICO_SIZES = [16, 24, 32, 48, 64, 128, 256];
const PNG_SIZE = 512;

/** 字形在 24 单位坐标系里的视觉重心（含右上角音符，比几何中心略偏右上）。 */
const GLYPH_CENTER = [12.35, 11.5];
const BASE_SCALE = 32;

/** 小尺寸下笔画只有半像素，稍微放大一点点换辨识度（光学修正，不改变字形）。 */
function scaleFor(size) {
  return size <= 24 ? 34 : BASE_SCALE;
}

/** 按尺寸生成一份居中的独立 SVG，避免在页面里再做坐标变换。 */
function svgForSize(size) {
  const scale = scaleFor(size);
  const tx = 512 - GLYPH_CENTER[0] * scale;
  const ty = 512 - GLYPH_CENTER[1] * scale;
  return svg.replace(
    /translate\([^)]*\) scale\([^)]*\)/,
    `translate(${tx.toFixed(1)} ${ty.toFixed(1)}) scale(${scale})`,
  );
}

// 固定 1 倍设备像素比，别让系统缩放把 16px 画成 20px
app.commandLine.appendSwitch('force-device-scale-factor', '1');
app.disableHardwareAcceleration();
app.setPath('userData', tmpDir);

/** 在页面里把每个尺寸的 SVG 画到对应画布上，返回 { [size]: base64 PNG }。 */
function rasterizeInPage(jobs) {
  return Promise.all(
    jobs.map(
      (job) =>
        new Promise((resolve, reject) => {
          const img = new Image();
          img.onerror = () => reject(new Error(`${job.size}px 的 SVG 解码失败`));
          img.onload = () => {
            const canvas = document.createElement('canvas');
            canvas.width = job.size;
            canvas.height = job.size;
            canvas.getContext('2d').drawImage(img, 0, 0, job.size, job.size);
            resolve({ [job.size]: canvas.toDataURL('image/png').split(',')[1] });
          };
          img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(job.svg)}`;
        }),
    ),
  ).then((parts) => Object.assign({}, ...parts));
}

/** 多尺寸 ICO：6 字节文件头 + 每张 16 字节目录项 + PNG 数据。 */
function buildIco(entries) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type: icon
  header.writeUInt16LE(entries.length, 4);

  const dirs = [];
  let offset = 6 + 16 * entries.length;
  for (const { size, png } of entries) {
    const d = Buffer.alloc(16);
    d.writeUInt8(size >= 256 ? 0 : size, 0); // 宽，0 表示 256
    d.writeUInt8(size >= 256 ? 0 : size, 1); // 高
    d.writeUInt8(0, 2); // 调色板颜色数
    d.writeUInt8(0, 3); // reserved
    d.writeUInt16LE(1, 4); // color planes
    d.writeUInt16LE(32, 6); // 位深
    d.writeUInt32LE(png.length, 8);
    d.writeUInt32LE(offset, 12);
    offset += png.length;
    dirs.push(d);
  }
  return Buffer.concat([header, ...dirs, ...entries.map((e) => e.png)]);
}

app.whenReady().then(async () => {
  try {
    mkdirSync(outDir, { recursive: true });
    mkdirSync(tmpDir, { recursive: true });

    const pagePath = join(tmpDir, 'raster.html');
    writeFileSync(pagePath, '<!doctype html><meta charset="utf-8"><body></body>', 'utf8');

    const win = new BrowserWindow({
      width: 400,
      height: 300,
      show: false,
      webPreferences: { contextIsolation: true, nodeIntegration: false },
    });
    await win.loadFile(pagePath);

    const sizes = [...ICO_SIZES, PNG_SIZE];
    const jobs = sizes.map((size) => ({ size, svg: svgForSize(size) }));
    const script = `(${rasterizeInPage.toString()})(${JSON.stringify(jobs)})`;
    /** @type {Record<string, string>} */
    const b64 = await win.webContents.executeJavaScript(script);
    win.destroy();

    const entries = [];
    for (const size of ICO_SIZES) {
      const png = Buffer.from(b64[size], 'base64');
      // PNG 头里 16..24 字节是大端宽高，顺手校验，别把空白图打进 ico
      if (png.length < 100 || png.readUInt32BE(16) !== size) {
        throw new Error(`${size}px 画出来不对（${png.length} 字节）`);
      }
      entries.push({ size, png });
      console.log(`[icons] ${size}x${size} ok`);
    }
    writeFileSync(join(outDir, 'icon.ico'), buildIco(entries));
    console.log(`[icons] icon.ico -> ${ICO_SIZES.join(' / ')}`);

    const big = Buffer.from(b64[PNG_SIZE], 'base64');
    writeFileSync(join(outDir, 'icon.png'), big);
    console.log(`[icons] icon.png -> ${PNG_SIZE}x${PNG_SIZE}，${big.length} 字节`);

    // 网页 favicon 用同一份源文件，避免两处图标漂移。
    copyFileSync(iconSource, join(root, 'web', 'public', 'icon.svg'));
    console.log('[icons] web/public/icon.svg 已同步');

    app.quit();
  } catch (err) {
    console.error(`[icons] 失败：${err.message}`);
    app.exit(1);
  }
});
