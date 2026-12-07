// 모든 페이지 공통: 로더, 스크롤 리빌, 헤더, 패럴랙스, 메뉴, 커서, 슬라이더
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const SITE = { hooks: [] }; // 페이지별 스크롤 동작은 SITE.hooks에 추가

/* loader */
let started = false;
const start = () => {
  if (started) return; started = true;
  $(".loader")?.classList.add("done"); document.body.classList.remove("loading");
  setTimeout(() => document.body.classList.add("ready"), $(".loader") ? 250 : 50);
};
reduce || !$(".loader") ? addEventListener("DOMContentLoaded", start) : addEventListener("load", () => setTimeout(start, 1200));
setTimeout(start, 4000); // 느린 폰트·이미지 때문에 멈추지 않게

/* reveal + counters */
const io = new IntersectionObserver(es => es.forEach(e => {
  if (!e.isIntersecting) return;
  e.target.classList.add("in"); io.unobserve(e.target);
  $$("[data-count]", e.target).forEach(c => {
    const to = +c.dataset.count, from = to > 1000 && to < 2100 ? to - 30 : 0, t0 = performance.now();
    const tick = now => { const p = Math.min((now - t0) / 1600, 1), v = Math.round(from + (to - from) * (1 - Math.pow(1 - p, 4)));
      c.textContent = to >= 2100 ? v.toLocaleString() : v; if (p < 1) requestAnimationFrame(tick); };
    if (!reduce) requestAnimationFrame(tick);
  });
}), { threshold: .15, rootMargin: "0px 0px -8% 0px" });
SITE.reveal = (root = document) => $$(".rv,.mask", root).forEach(el => io.observe(el));

/* scroll: progress, header, parallax + page hooks */
let lastY = 0, ticking = false;
SITE.update = () => {
  const header = $("header"), bar = $(".progress");
  const y = scrollY, vh = innerHeight, max = document.documentElement.scrollHeight - vh;
  bar.style.transform = `scaleX(${max ? y / max : 0})`;
  header.classList.toggle("solid", y > 60);
  header.classList.toggle("hide", y > lastY && y > vh * .8 && !document.body.classList.contains("menu-open"));
  lastY = y;
  if (!reduce) $$("[data-speed]").forEach(el => {
    const r = el.parentElement.getBoundingClientRect();
    if (r.bottom < 0 || r.top > vh) return;
    const off = (r.top + r.height / 2 - vh / 2) * +el.dataset.speed;
    el.style.transform = el.tagName === "IMG" ? `translateY(${off}px) scale(1.18)` : `translateY(${-off}px)`;
  });
  SITE.hooks.forEach(f => f(vh));
  ticking = false;
};
addEventListener("scroll", () => { if (!ticking) { ticking = true; requestAnimationFrame(SITE.update); } }, { passive: true });

/* slider: .slider 안의 .slides img 를 < > 버튼·스와이프·키보드로 넘김 */
SITE.slider = el => {
  const imgs = $$(".slides img", el), cap = $(".s-cap", el), num = $(".s-num b", el), fill = $(".s-bar span", el);
  let cur = 0;
  $(".s-num", el).lastChild.textContent = " / " + String(imgs.length).padStart(2, "0");
  const go = i => {
    const prev = cur; cur = (i + imgs.length) % imgs.length;
    imgs.forEach((m, j) => { m.classList.toggle("on", j === cur); m.classList.toggle("out", j === prev && prev !== cur); });
    setTimeout(() => imgs[prev] !== imgs[cur] && imgs[prev].classList.remove("out"), 1200);
    if (cap) cap.innerHTML = imgs[cur].dataset.en ? `<i>${imgs[cur].dataset.en}</i>${imgs[cur].dataset.ko}` : "";
    num.textContent = String(cur + 1).padStart(2, "0");
    fill.style.transform = `scaleX(${(cur + 1) / imgs.length})`;
  };
  $(".s-prev", el).onclick = () => go(cur - 1);
  $(".s-next", el).onclick = () => go(cur + 1);
  el.tabIndex = 0;
  el.addEventListener("keydown", e => { if (e.key === "ArrowLeft") go(cur - 1); if (e.key === "ArrowRight") go(cur + 1); });
  let sx = null;
  const box = $(".slides", el);
  box.addEventListener("pointerdown", e => sx = e.clientX);
  box.addEventListener("pointerup", e => { if (sx !== null && Math.abs(e.clientX - sx) > 40) go(cur + (e.clientX < sx ? 1 : -1)); sx = null; });
  go(0);
};

addEventListener("DOMContentLoaded", () => {
  $$(".slider .slides, .trio .ph, .wview").forEach(el => el.classList.add("mask"));
  $$(".stats>div, .pillars>div, .why-grid>div").forEach(el => el.dataset.tilt = "");
  SITE.reveal();
  $$(".slider").forEach(SITE.slider);
  SITE.update();

  /* mobile menu */
  const mb = $(".menu-btn");
  const toggleMenu = open => { document.body.classList.toggle("menu-open", open); mb.setAttribute("aria-expanded", open); mb.setAttribute("aria-label", open ? "메뉴 닫기" : "메뉴 열기"); };
  mb.onclick = () => toggleMenu(!document.body.classList.contains("menu-open"));
  $$("#nav a").forEach(a => a.addEventListener("click", () => toggleMenu(false)));

  /* custom cursor */
  if (matchMedia("(hover:hover) and (pointer:fine)").matches && !reduce) {
    const c = $(".cursor"), d = $(".cursor-dot"); let mx = innerWidth / 2, my = innerHeight / 2, cx = mx, cy = my;
    addEventListener("mousemove", e => { mx = e.clientX; my = e.clientY; d.style.transform = `translate(${mx}px,${my}px)`; });
    (function loop() { cx += (mx - cx) * .15; cy += (my - cy) * .15; c.style.transform = `translate(${cx}px,${cy}px)`; requestAnimationFrame(loop); })();
    document.addEventListener("mouseover", e => { const t = e.target.closest("[data-cursor]"); c.classList.toggle("big", !!t); c.textContent = t ? t.dataset.cursor : ""; });
  }

  if (reduce) return;
  /* marquee: 기본 속도로 흐르다가 스크롤 속도만큼 빨라지고 기울어짐 */
  const mq = $(".marquee div");
  if (mq) {
    let x = 0, v = 0, py = scrollY;
    (function run() {
      v += ((scrollY - py) - v) * .1; py = scrollY;
      x -= .6 + Math.min(Math.abs(v), 60) * .25;
      const half = mq.scrollWidth / 2; if (-x >= half) x += half;
      mq.style.transform = `translateX(${x}px) skewX(${Math.max(-12, Math.min(12, -v * .3))}deg)`;
      requestAnimationFrame(run);
    })();
  }
  if (!matchMedia("(hover:hover) and (pointer:fine)").matches) return;
  /* magnetic buttons */
  $$(".btn, .s-btn").forEach(b => {
    b.addEventListener("mousemove", e => { const r = b.getBoundingClientRect(); b.style.transform = `translate(${(e.clientX - r.left - r.width / 2) * .25}px,${(e.clientY - r.top - r.height / 2) * .35}px)`; });
    b.addEventListener("mouseleave", () => b.style.transform = "");
  });
  /* 3D tilt */
  document.addEventListener("mousemove", e => {
    const t = e.target.closest("[data-tilt]"); if (!t) return;
    const r = t.getBoundingClientRect(), dx = (e.clientX - r.left) / r.width - .5, dy = (e.clientY - r.top) / r.height - .5;
    t.style.transform = `perspective(1000px) rotateY(${dx * 8}deg) rotateX(${-dy * 8}deg) scale(1.015)`;
  });
  document.addEventListener("mouseout", e => { const t = e.target.closest("[data-tilt]"); if (t && !t.contains(e.relatedTarget)) t.style.transform = ""; });
  /* hero mouse parallax */
  const hw = $(".hero .wrap");
  if (hw) $(".hero").addEventListener("mousemove", e => { hw.style.transform = `translate(${(e.clientX / innerWidth - .5) * -18}px,${(e.clientY / innerHeight - .5) * -10}px)`; });
});
