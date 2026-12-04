// The four agents as small SVG characters. Each has a body colour, a card
// colour and one prop that says what it does: Nova's antenna star (ideas),
// Mila's beret and brush (pictures), Rex's goggles (building), Quinn's
// magnifier (checking). Drawn by hand here so the page needs no image assets.

export const AGENTS = {
  planner: { name: 'Nova', role: '产品规划', card: '#7c5cff', body: ['#c9b8ff', '#8f6bff'], blurb: '把一句话需求变成清晰的方向：风格、配色、页面结构和要做的交互。' },
  artist: { name: 'Mila', role: '视觉设计', card: '#ff4f9a', body: ['#ffc2dc', '#ff6aa9'], blurb: '为每个作品拍摄专属图片：主视觉、产品、场景，风格和品牌一致。' },
  engineer: { name: 'Rex', role: '工程师', card: '#2f7bff', body: ['#b9d6ff', '#5c9bff'], blurb: '把计划和图片写成完整的页面，交互、动效、数据保存一次到位。' },
  qa: { name: 'Quinn', role: '测试', card: '#19c37d', body: ['#c4f5db', '#3ddc97'], blurb: '在浏览器里把作品真正跑起来，抓到报错就交回 Rex 修复。' },
};

const PROPS = {
  planner: `<path d="M60 22 V8" stroke="#5b3fd9" stroke-width="3" stroke-linecap="round"/>
    <path d="M60 0 l3.2 6.4 7 1-5.1 5 1.2 7-6.3-3.3-6.3 3.3 1.2-7-5.1-5 7-1z" fill="#ffd84d" stroke="#e6a800" stroke-width="1.2" stroke-linejoin="round"/>`,
  artist: `<path d="M30 30 C28 16 52 10 70 14 C86 17 94 26 88 32 C74 26 46 24 30 30Z" fill="#2b2140"/>
    <circle cx="76" cy="13" r="4" fill="#2b2140"/>
    <path d="M94 70 L110 50" stroke="#8a5a3c" stroke-width="5" stroke-linecap="round"/>
    <path d="M108 52 l6-8 3 3-7 7z" fill="#ffd84d"/>`,
  engineer: `<path d="M19 50 H34 M58 52 H62 M86 50 H101" stroke="#1d2b55" stroke-width="6" stroke-linecap="round"/>
    <circle cx="46" cy="52" r="12" fill="rgba(233,243,255,.25)" stroke="#1d2b55" stroke-width="5"/>
    <circle cx="74" cy="52" r="12" fill="rgba(233,243,255,.25)" stroke="#1d2b55" stroke-width="5"/>`,
  qa: `<circle cx="96" cy="78" r="11" fill="rgba(255,255,255,.55)" stroke="#145c3d" stroke-width="5"/>
    <path d="M88 88 L80 98" stroke="#145c3d" stroke-width="6" stroke-linecap="round"/>`,
};

// Eyes sit behind the goggles for Rex, so draw them smaller there.
function face(agent) {
  const small = agent === 'engineer';
  const r = small ? 4.5 : 7;
  const pr = small ? 2.6 : 4;
  return `<circle cx="46" cy="52" r="${r}" fill="#fff"/><circle cx="74" cy="52" r="${r}" fill="#fff"/>
    <circle cx="47.5" cy="53.5" r="${pr}" fill="#1a1530"/><circle cx="75.5" cy="53.5" r="${pr}" fill="#1a1530"/>
    <circle cx="36" cy="66" r="5" fill="#ff7aa8" opacity=".45"/><circle cx="84" cy="66" r="5" fill="#ff7aa8" opacity=".45"/>
    <path d="M53 68 Q60 75 67 68" stroke="#1a1530" stroke-width="3.2" fill="none" stroke-linecap="round"/>`;
}

export function mascot(agent, size = 120) {
  const a = AGENTS[agent] ?? AGENTS.planner;
  const id = `m-${agent}-${Math.random().toString(36).slice(2, 7)}`;
  const body = `<path d="M60 22 C88 22 102 44 102 70 C102 98 84 110 60 110 C36 110 18 98 18 70 C18 44 32 22 60 22Z" fill="url(#${id})"/>
    <ellipse cx="44" cy="38" rx="10" ry="6" fill="#fff" opacity=".35" transform="rotate(-25 44 38)"/>`;
  const props = PROPS[agent] ?? '';
  // Props drawn over the head go after the body; the brush/magnifier too.
  return `<svg viewBox="0 0 120 120" width="${size}" height="${size}" aria-hidden="true" class="mascot">
    <defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a.body[0]}"/><stop offset="1" stop-color="${a.body[1]}"/></linearGradient></defs>
    ${body}${face(agent)}${props}</svg>`;
}
