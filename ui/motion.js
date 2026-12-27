// Пружины как в iOS: response — «скорость» в секундах, damping — насколько гасится отскок.
const Motion = (() => {
  function spring(response, damping) {
    const w = (2 * Math.PI) / response;
    const wd = w * Math.sqrt(1 - damping * damping);
    const time = Math.log(1000) / (damping * w);
    const steps = [];
    for (let i = 0; i <= 40; i++) {
      const t = (time * i) / 40;
      const x = 1 - Math.exp(-damping * w * t) * (Math.cos(wd * t) + ((damping * w) / wd) * Math.sin(wd * t));
      steps.push(i === 40 ? 1 : +x.toFixed(4));
    }
    return { easing: `linear(${steps.join(',')})`, duration: Math.round(time * 1000) };
  }
  const bouncy = spring(0.42, 0.74);
  const smooth = spring(0.44, 0.9);
  const root = document.documentElement.style;
  root.setProperty('--spring', bouncy.easing);
  root.setProperty('--spring-t', bouncy.duration + 'ms');
  root.setProperty('--smooth', smooth.easing);
  root.setProperty('--smooth-t', smooth.duration + 'ms');
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  return { bouncy, smooth, calm };
})();
