// 소리: 7시간을 30초로 돌릴 때 ‘하겠습니다’가 한 번 나올 때마다 한 방울씩 떨어집니다. 녹음 파일 없이 브라우저가 그 자리에서 만듭니다.
const sound = (() => {
  const NOTE = [220, 261.63, 293.66, 329.63, 392, 440, 523.25, 587.33, 659.25, 783.99];      // 라 단조 다섯 음
  let c = null, k = null, pad = null, last = 0, step = 0;
  const kit = (ctx) => {                                   // 울림과 전체 크기
    const out = ctx.createGain(), wet = ctx.createGain(), room = ctx.createConvolver(), press = ctx.createDynamicsCompressor(), n = ctx.sampleRate * 2.6, b = ctx.createBuffer(2, n, ctx.sampleRate);
    for (const d of [0, 1]) { const x = b.getChannelData(d); for (let i = 0; i < n; i++) x[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 3.2; }
    room.buffer = b; out.gain.value = 0.62; wet.gain.value = 0.3; out.connect(press); out.connect(room); room.connect(wet); wet.connect(press); press.connect(ctx.destination);
    const tone = (f, t, long, vol, type = "sine", to = f, side = 0) => {
      const o = ctx.createOscillator(), g = ctx.createGain(), p = ctx.createStereoPanner(); o.type = type; o.frequency.setValueAtTime(f, t); if (to !== f) o.frequency.exponentialRampToValueAtTime(to, t + long * 0.5);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + long); p.pan.value = side; o.connect(g); g.connect(p); p.connect(out); o.start(t); o.stop(t + long + 0.05);
    };
    return {
      out, tone,
      drop(t, i, side) { const f = NOTE[i % NOTE.length]; tone(f * 2, t, 1.1, 0.17, "sine", f * 2, side); tone(f * 4.01, t, 0.26, 0.05, "sine", f * 4.01, side); },
      hit(t, good) { tone(92, t, 1.5, 0.62, "sine", 38); for (const [j, f] of (good ? [261.63, 329.63, 392, 523.25] : [220, 261.63, 329.63, 392]).entries()) tone(f, t + 0.03 * j, 2.4, 0.075, "triangle", f, (j - 1.5) * 0.3); },
      end(t) { tone(65.4, t, 3.4, 0.4, "sine", 65.4); for (const [j, f] of [261.63, 392, 523.25, 659.25, 783.99].entries()) tone(f, t + 0.11 * j, 3.6, 0.07, "triangle", f, (j - 2) * 0.25); },
      under(t) {                                          // 바닥에 깔리는 낮은 소리
        const g = ctx.createGain(), low = ctx.createBiquadFilter(), os = [55, 82.5, 110.3].map((f) => { const o = ctx.createOscillator(); o.type = "triangle"; o.frequency.value = f; o.connect(low); o.start(t); return o; });
        low.type = "lowpass"; low.frequency.setValueAtTime(140, t); low.frequency.linearRampToValueAtTime(420, t + 26); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.05, t + 3); low.connect(g); g.connect(out);
        return (at, long = 1.2) => { g.gain.cancelScheduledValues(at); g.gain.setTargetAtTime(0.0001, at, long / 4); os.forEach((o) => o.stop(at + long * 2)); };
      },
    };
  };
  const off = () => mine("mute") === "1";
  const on = () => { if (off()) return false; try { if (!c) { c = new (window.AudioContext || window.webkitAudioContext)(); k = kit(c); } if (c.state === "suspended") c.resume(); return true; } catch { return false; } };
  const stop = () => { pad?.(c.currentTime, 0.6); pad = null; };
  return {
    kit, off, stop,
    start() { stop(); step = 0; last = 0; if (on()) pad = k.under(c.currentTime + 0.05); },
    drop(i, side) { if (off() || !k || !pad) return; const t = Math.max(c.currentTime, last + 0.07); if (t > c.currentTime + 0.5) return; last = t; k.drop(t, [4, 7, 5, 9, 6, 8, 3, 7, 5, 6][step++ % 10], side); },      // 한꺼번에 나오면 조금씩 벌려 놓습니다
    hit(good) { if (on()) k.hit(c.currentTime + 0.01, good); },
    end() { if (on()) { k.end(c.currentTime + 0.01); stop(); } },
    button() { const b = el("button", { type: "button", className: "rx mute", onclick: () => { mine("mute", off() ? "0" : "1"); if (off()) stop(); else { on(); pad = k?.under(c.currentTime); } b.textContent = off() ? "소리 켜기" : "소리 끄기"; } }, off() ? "소리 켜기" : "소리 끄기"); return b; },
  };
})();
