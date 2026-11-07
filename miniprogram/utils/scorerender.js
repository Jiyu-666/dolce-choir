/**
 * 四声部混排谱面的 canvas 2d 渲染（纯 ctx 调用、不引用 wx，node 可用假 ctx 测）。
 *
 * 当前用矢量几何画符头 / 符干 / 加线 / 小节线，简谱数字用系统字体绘制；
 * **未接入 Bravura / SMuFL 字形**（wx.loadFontFace 本地路径与 measureText 可行性
 * 属于 M-A1 待实测项，不假造成功）。谱号、调号、临时记号字形因此暂不绘制，
 * 升降号以简谱数字前缀文本表示。
 */
const {
  STAFF_LINES,
  staffStepOf,
  ledgerLinesAbove,
  ledgerLinesBelow,
  visibleRange,
} = require('./scorelayout.js');

const COLORS = {
  ink: '#2b2b2b',
  staff: '#c9bdb1',
  label: '#8a6d5a',
  bar: '#7a6a5c',
  highlight: '#c0392b',
};

function setFont(ctx, size, bold) {
  ctx.font = (bold ? 'bold ' : '') + Math.round(size) + 'px sans-serif';
}

function barline(ctx, x, top, bottom, double) {
  ctx.strokeStyle = COLORS.bar;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x, top);
  ctx.lineTo(x, bottom);
  if (double) {
    ctx.moveTo(x + 3, top);
    ctx.lineTo(x + 3, bottom);
  }
  ctx.stroke();
}

/** 画一个系统：四组（五线谱行 + 简谱行）纵向堆叠，同拍共用横坐标。 */
function renderSystem(ctx, system, options) {
  const opts = options || {};
  const fontSize = system.fontSize;
  const lineGap = system.lineGap;
  const x0 = system.x0;
  const columnWidth = system.columnWidth;
  const staffRight = x0 + Math.max(1, system.columnCount) * columnWidth;
  const groups = system.groups || [];
  if (!groups.length) return { notes: 0, barlines: 0 };

  const staffTop = groups[0].staffTop;
  const staffBottom = groups[groups.length - 1].staffBottom;

  ctx.save();
  // 系统编号
  ctx.fillStyle = COLORS.label;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  setFont(ctx, fontSize * 0.42, false);
  ctx.fillText(String(system.index + 1), 2, staffTop - fontSize * 0.8);

  // 小节线：按任一声部在该列的 measure 变化判界，右侧画终止线
  const measureByColumn = new Map();
  for (const g of groups) {
    for (const n of g.notes) {
      if (!measureByColumn.has(n.column)) measureByColumn.set(n.column, n.measure);
    }
  }
  let previousMeasure = null;
  let barlines = 0;
  for (let i = 0; i < system.columnCount; i++) {
    const measure = measureByColumn.get(system.startColumn + i);
    if (measure !== undefined && previousMeasure !== null && measure !== previousMeasure) {
      barline(ctx, x0 + i * columnWidth, staffTop, staffBottom, false);
      barlines += 1;
    }
    if (measure !== undefined) previousMeasure = measure;
  }
  barline(ctx, staffRight, staffTop, staffBottom, true);
  barlines += 1;

  let noteCount = 0;
  for (const g of groups) {
    const highlighted = opts.highlightRole && opts.highlightRole === g.role;
    // 声部标签
    ctx.fillStyle = highlighted ? COLORS.highlight : COLORS.label;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    setFont(ctx, fontSize * 0.5, highlighted);
    ctx.fillText(g.role, 2, (g.staffTop + g.staffBottom) / 2);

    // 五线谱五条线
    ctx.strokeStyle = COLORS.staff;
    ctx.lineWidth = Math.max(0.8, lineGap * 0.12);
    ctx.beginPath();
    for (let k = 0; k < STAFF_LINES; k++) {
      const y = g.staffTop + k * lineGap;
      ctx.moveTo(x0, y);
      ctx.lineTo(staffRight, y);
    }
    ctx.stroke();

    const digitY = g.jianpuTop + (system.jianpuHeight || fontSize * 1.4) * 0.55;
    for (const n of g.notes) {
      const localColumn = n.column === undefined ? 0 : n.column - system.startColumn;
      const x = x0 + localColumn * columnWidth + columnWidth / 2;
      const rel = staffStepOf(n.pitch) - g.refStep;
      const y = g.staffBottom - rel * (lineGap / 2);
      const headRadius = lineGap * 0.46;

      // 上加线 / 下加线
      const above = ledgerLinesAbove(rel);
      const below = ledgerLinesBelow(rel);
      if (above || below) {
        ctx.strokeStyle = COLORS.ink;
        ctx.lineWidth = Math.max(0.8, lineGap * 0.14);
        ctx.beginPath();
        for (let k = 1; k <= above; k++) {
          const ly = g.staffTop - k * lineGap;
          ctx.moveTo(x - headRadius * 1.8, ly);
          ctx.lineTo(x + headRadius * 1.8, ly);
        }
        for (let k = 1; k <= below; k++) {
          const ly = g.staffBottom + k * lineGap;
          ctx.moveTo(x - headRadius * 1.8, ly);
          ctx.lineTo(x + headRadius * 1.8, ly);
        }
        ctx.stroke();
      }

      // 符头 + 符干（低音朝下、高音朝上，与网页端 noteStem 的方向语义一致）
      ctx.fillStyle = COLORS.ink;
      ctx.beginPath();
      ctx.arc(x, y, headRadius, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = COLORS.ink;
      ctx.lineWidth = Math.max(0.8, lineGap * 0.14);
      ctx.beginPath();
      const stemX = x + (rel < 4 ? headRadius : -headRadius);
      ctx.moveTo(stemX, y);
      ctx.lineTo(stemX, y + (rel < 4 ? -lineGap * 2.2 : lineGap * 2.2));
      ctx.stroke();

      // 简谱数字（含升降号前缀）
      ctx.fillStyle = highlighted ? COLORS.highlight : COLORS.ink;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      setFont(ctx, fontSize, true);
      ctx.fillText((n.accidental || '') + (n.digit || '0'), x, digitY);

      // 高 / 低八度点
      const dotRadius = Math.max(1, fontSize * 0.045);
      for (let k = 0; k < (n.dotsAbove || 0); k++) {
        ctx.beginPath();
        ctx.arc(x, digitY - fontSize * 0.62 - k * dotRadius * 2.6, dotRadius, 0, Math.PI * 2);
        ctx.fill();
      }
      for (let k = 0; k < (n.dotsBelow || 0); k++) {
        ctx.beginPath();
        ctx.arc(x, digitY + fontSize * 0.62 + k * dotRadius * 2.6, dotRadius, 0, Math.PI * 2);
        ctx.fill();
      }

      // 减时线（画在数字下方，层数即时值线数）
      for (let k = 0; k < (n.beams || 0); k++) {
        ctx.fillRect(x - fontSize * 0.32, digitY + fontSize * 0.62 + k * lineGap * 0.36,
          fontSize * 0.64, Math.max(1, fontSize * 0.05));
      }
      // 延音横线
      for (let k = 0; k < (n.dashes || 0); k++) {
        ctx.fillRect(x + fontSize * 0.42 + k * fontSize * 0.22, digitY,
          fontSize * 0.16, Math.max(1, fontSize * 0.05));
      }
      // 附点
      if (n.augDot) {
        ctx.beginPath();
        ctx.arc(x + fontSize * 0.46, digitY + fontSize * 0.24, dotRadius, 0, Math.PI * 2);
        ctx.fill();
      }
      noteCount += 1;
    }
  }
  ctx.restore();
  return { notes: noteCount, barlines };
}

/**
 * 只画可视区 ±1 屏。canvas 覆盖视口，靠 translate(-scrollTop) 把绝对版面坐标
 * 映射到屏幕；返回绘制/跳过系统数，便于真机排查与单测断言。
 */
function renderVisible(ctx, score, scrollTop, viewportHeight, options) {
  const opts = options || {};
  const width = opts.width || (score.systems[0] ? score.systems[0].width : 360);
  const range = visibleRange(score, scrollTop, viewportHeight, opts.paddingScreens);
  ctx.save();
  if (typeof ctx.clearRect === 'function') ctx.clearRect(0, 0, width, viewportHeight);
  ctx.translate(0, -(scrollTop || 0));
  let notes = 0;
  let barlines = 0;
  for (let i = range.from; i < range.to; i++) {
    const stat = renderSystem(ctx, score.systems[i], opts);
    notes += stat.notes;
    barlines += stat.barlines;
  }
  ctx.restore();
  return {
    from: range.from,
    to: range.to,
    drawn: range.to - range.from,
    skipped: score.systems.length - (range.to - range.from),
    notes,
    barlines,
  };
}

module.exports = { COLORS, renderSystem, renderVisible };
