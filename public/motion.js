// Page-wide motion for the home page: staggered scroll reveals, cursor
// spotlight, 3D card tilt, magnetic buttons, parallax glows and a scroll
// progress bar. Content rendered later (gallery, plans) is picked up by a
// MutationObserver. Everything is skipped under prefers-reduced-motion.
//
// Reveal uses the `translate` property and tilt uses `transform`, so the two
// compose instead of overwriting each other.

const REVEAL = '.block-head, .show, .agent-card, .plan, .qa, .globe-wrap, .story-side, .cta-band, .marquee, .card';
const TILT = '.show-frame, .agent-card, .plan, .story-card';

export function startMotion() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  document.documentElement.classList.add('motion');

  // ----- staggered reveal -----
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      e.target.classList.add('in');
      io.unobserve(e.target);
    }
  }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });

  const scan = (root = document) => {
    root.querySelectorAll?.(REVEAL).forEach((el) => {
      if (el.classList.contains('rv')) return;
      // Siblings of the same kind come in one after another.
      const kin = [...el.parentElement.children].filter((c) => c.matches(REVEAL));
      el.style.setProperty('--d', `${Math.min(kin.indexOf(el), 6) * 90}ms`);
      el.classList.add('rv');
      io.observe(el);
    });
  };
  scan();
  new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach((n) => n.nodeType === 1 && scan(n.parentElement ?? n))))
    .observe(document.getElementById('home'), { childList: true, subtree: true });

  // ----- hero spotlight + glow parallax -----
  const hero = document.querySelector('.hero');
  hero.addEventListener('pointermove', (e) => {
    const r = hero.getBoundingClientRect();
    hero.style.setProperty('--mx', `${e.clientX - r.left}px`);
    hero.style.setProperty('--my', `${e.clientY - r.top}px`);
    hero.style.setProperty('--px', ((e.clientX - r.left) / r.width - 0.5).toFixed(3));
    hero.style.setProperty('--py', ((e.clientY - r.top) / r.height - 0.5).toFixed(3));
  });

  // ----- scroll progress + parallax -----
  const bar = document.createElement('div');
  bar.className = 'progress';
  document.body.append(bar);
  let ticking = false;
  addEventListener('scroll', () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      ticking = false;
      const max = document.documentElement.scrollHeight - innerHeight;
      bar.style.transform = `scaleX(${max > 0 ? scrollY / max : 0})`;
      hero.style.setProperty('--sy', `${Math.min(scrollY, 900)}`);
    });
  }, { passive: true });

  // ----- 3D tilt -----
  document.addEventListener('pointermove', (e) => {
    const el = e.target.closest?.(TILT);
    if (!el || document.body.classList.contains('in-workspace')) return;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    el.style.transform = `perspective(900px) rotateY(${x * 7}deg) rotateX(${-y * 7}deg) translateZ(0)`;
    el.style.setProperty('--gx', `${(x + 0.5) * 100}%`);
    el.style.setProperty('--gy', `${(y + 0.5) * 100}%`);
    el.classList.add('tilting');
  });
  document.addEventListener('pointerout', (e) => {
    const el = e.target.closest?.(TILT);
    if (el && !el.contains(e.relatedTarget)) { el.style.transform = ''; el.classList.remove('tilting'); }
  });

  // ----- magnetic buttons -----
  document.addEventListener('pointermove', (e) => {
    const b = e.target.closest?.('.go, .plan-cta, .nav-btn');
    if (!b) return;
    const r = b.getBoundingClientRect();
    b.style.translate = `${((e.clientX - r.left) / r.width - 0.5) * 8}px ${((e.clientY - r.top) / r.height - 0.5) * 6}px`;
  });
  document.addEventListener('pointerout', (e) => {
    const b = e.target.closest?.('.go, .plan-cta, .nav-btn');
    if (b && !b.contains(e.relatedTarget)) b.style.translate = '';
  });
}
