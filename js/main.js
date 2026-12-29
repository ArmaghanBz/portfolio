const $ = s => document.querySelector(s);
const root = document.documentElement;
const still = () => root.classList.contains('still');

// Pause button. Clips play only while on screen; when motion is off they get controls instead.
{
  const button = $('#motion'), clips = [...document.querySelectorAll('video[data-auto]')], visible = new Set();
  // play() also rejects when a pause interrupts it, which is not a refusal to autoplay
  const play = v => v.play().catch(e => { if (e.name === 'NotAllowedError') v.controls = true; });
  const apply = () => {
    const off = still();
    button.setAttribute('aria-label', off ? 'Play animations' : 'Pause animations');
    clips.forEach(v => { v.controls = off; if (!off && visible.has(v)) play(v); else v.pause(); });
  };
  const seen = new IntersectionObserver(list => list.forEach(({ target, isIntersecting }) => {
    if (isIntersecting) visible.add(target); else visible.delete(target);
    if (still()) return;
    if (isIntersecting) play(target); else target.pause();
  }), { threshold: .25 });
  clips.forEach(v => seen.observe(v));
  button.addEventListener('click', () => {
    root.classList.toggle('still');
    try { localStorage.setItem('motion', still() ? 'off' : 'on'); } catch {}
    apply();
  });
  apply();
}

// The line of stops at the side
{
  const route = $('#route');
  const links = [...document.querySelectorAll('.stop')].map(el => {
    const a = document.createElement('a'), label = document.createElement('span');
    a.href = '#' + el.id;
    label.textContent = el.dataset.stop;
    a.append(label);
    route.append(a);
    return a;
  });
  addEventListener('stop', e => links.forEach((a, i) => {
    a.classList.toggle('past', i <= e.detail);
    if (i === e.detail) a.setAttribute('aria-current', 'location'); else a.removeAttribute('aria-current');
  }));
}

{
  const box = $('#trailer'), video = box.querySelector('video');
  $('#watch').addEventListener('click', () => { box.showModal(); video.play().catch(() => {}); });
  box.querySelector('button').addEventListener('click', () => box.close());
  box.addEventListener('click', e => { if (e.target === box) box.close(); });
  box.addEventListener('close', () => video.pause());
}

{
  const copy = $('#copy');
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText('armaghanbinzahid@gmail.com');
      copy.textContent = 'Copied';
    } catch {
      copy.textContent = 'Select the address above';
    }
    setTimeout(() => { copy.textContent = 'Copy email'; }, 2000);
  });
}

// Honk: the button, or a tap on the map itself, makes the truck hop
{
  let audio;
  const honk = () => {
    dispatchEvent(new Event('honk'));
    audio ??= new AudioContext();
    const out = audio.createGain();
    out.connect(audio.destination);
    out.gain.value = 0;
    [[0, .12], [.17, .3]].forEach(([at, long]) => {
      const t = audio.currentTime + at;
      out.gain.setTargetAtTime(.05, t, .008);
      out.gain.setTargetAtTime(0, t + long, .02);
    });
    [392, 494].forEach(hz => {
      const o = audio.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = hz;
      o.connect(out);
      o.start();
      o.stop(audio.currentTime + .7);
    });
  };
  $('#honk').addEventListener('click', honk);
  document.addEventListener('click', e => { if (root.classList.contains('ready') && e.target.matches('main, body, html, canvas')) honk(); });
}
