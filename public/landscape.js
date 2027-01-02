(() => {
  const canvas = document.querySelector("#landscape");
  const ctx = canvas?.getContext("2d");
  if (!ctx) return;
  const { width: W, height: H } = canvas;

  function draw() {
    const dark = document.documentElement.dataset.theme === "dark";
    let seed = 8377;
    const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    const jitter = amount => (random() * 2 - 1) * amount;
    const paper = dark ? "#1c211f" : "#ffffff";
    const snow = dark ? "#accfbc" : "#fafbf4";
    const ink = dark ? "#a8d7c0" : "#104f44";
    const rock = dark ? "#427366" : "#488576";
    const shadow = dark ? "#30564e" : "#206352";
    const mist = dark ? "#82aa97" : "#d2e2d8";
    const forest = dark
      ? ["#649481", "#477666", "#2b594c", "#153f36", "#0d312b"]
      : ["#b8d1c5", "#86b4a3", "#58917f", "#2a705e", "#094c41"];

    ctx.clearRect(0, 0, W, H);
    ctx.lineCap = ctx.lineJoin = "round";

    function path(points) {
      ctx.beginPath();
      for (const [x, y] of points) ctx.lineTo(x, y);
    }
    function fill(points, color) {
      path(points);
      ctx.fillStyle = color;
      ctx.fill();
    }
    function line(points, color, width = 1.6) {
      path(points);
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.stroke();
    }
    function gradient(x1, y1, x2, y2, ...stops) {
      const paint = ctx.createLinearGradient(x1, y1, x2, y2);
      stops.forEach(([offset, color]) => paint.addColorStop(offset, color));
      return paint;
    }
    // Subdivide ridgelines at several scales so adjacent facets share an edge.
    function rough(points, amount = .12) {
      const result = [points[0]];
      function segment([x, y], [u, v]) {
        const length = Math.hypot(u - x, v - y);
        if (length < 5) { result.push([u, v]); return; }
        const middle = [(x + u) / 2 + jitter(amount) * (v - y), (y + v) / 2 + jitter(amount) * (u - x)];
        segment([x, y], middle);
        segment(middle, [u, v]);
      }
      for (let i = 1; i < points.length; i++) segment(points[i - 1], points[i]);
      return result;
    }

    // Sun, thin streaks of cloud and a few distant birds.
    const glow = ctx.createRadialGradient(772, 108, 69, 772, 108, 128);
    glow.addColorStop(0, dark ? "#f9ae741b" : "#ffd29346");
    glow.addColorStop(1, "#ffb37300");
    ctx.fillStyle = glow;
    ctx.fillRect(600, 0, 345, 275);
    ctx.beginPath();
    ctx.arc(772, 108, 71, 0, Math.PI * 2);
    ctx.fillStyle = gradient(0, 38, 0, 178, [0, "#f69363"], [1, "#ffc58b"]);
    ctx.fill();
    for (let i = 0; i < 49; i++) {
      const x = random() * 1090 + 145;
      const y = 82 + random() * 99;
      const w = 18 + random() * 122;
      fill([[x - w, y], [x, y - random() * 4], [x + w, y]], paper + "8a");
      if (i % 3 === 0) line([[x - w, y + 3], [x, y + 3]], mist + "68", 1);
    }
    for (const [x, y, size] of [[581, 55, 11], [617, 39, 14], [648, 62, 9], [892, 83, 7], [912, 71, 10]]) {
      ctx.beginPath();
      ctx.moveTo(x - size, y - .28 * size);
      ctx.quadraticCurveTo(x - size * .3, y - size * .28, x, y + size * .26);
      ctx.quadraticCurveTo(x + size * .3, y - size * .5, x + size, y - size * .58);
      ctx.strokeStyle = ink;
      ctx.lineWidth = size * .19;
      ctx.stroke();
    }

    const distant = rough([[60, 186], [207, 130], [311, 149], [490, 99], [569, 124], [626, 94],
      [666, 134], [706, 151], [745, 136], [790, 169], [843, 133], [876, 146], [927, 112],
      [1008, 160], [1117, 143], [1180, 103], [1240, 156], [1380, 200]], .16);
    fill([...distant, [1380, 289], [60, 289]], gradient(0, 113, 0, 247, [0, mist], [1, paper]));
    line(distant, mist, 2);
    for (const [x, y] of [[626, 94], [745, 136], [845, 133], [1180, 103]]) {
      for (let i = 0; i < 18; i++) {
        const a = x + Math.sin(i * 13) * 13;
        const b = y + 8 + i * 1.7;
        const len = 23 + Math.cos(i * 17) * 22;
        line([[a, b], [a - len * .36, b + len * .53], [a - len, b + len]], rock + "43", 1.4);
      }
    }

    function mountain(cx, cy, scale, direction) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(scale * direction, scale);
      const skyline = rough([[-428, 217], [-306, 142], [-245, 133], [-174, 80], [-151, 99],
        [-99, 70], [-52, 44], [-36, 15], [-18, 20], [0, 0], [25, 16], [51, 53],
        [80, 74], [96, 70], [140, 111], [174, 129], [196, 119], [243, 165], [352, 212]], .155);
      const boundary = [...skyline, [352, 300], [-428, 300]];
      fill(boundary, snow);
      ctx.clip();
      const base = gradient(0, 19, 0, 218, [0, shadow], [.63, rock], [1, mist]);
      // Shadow faces, with uneven descending bands of striated rock.
      for (const [x, y, dx, dy, span] of [[0, -3, -127, 205, 247], [-170, 73, -91, 117, 145],
        [95, 68, -28, 124, 80], [196, 114, -18, 100, 61], [-259, 130, -42, 87, 104]]) {
        const left = rough([[x, y], [x + dx - span, y + dy * .67], [x + dx - span * .85, y + dy]]);
        const edge = rough([[x, y], [x + dx * .15, y + dy * .26], [x + dx * .56, y + dy * .57], [x + dx, y + dy]], .17);
        const face = [...left, ...edge.slice().reverse()];
        fill(face, base);
        ctx.save();
        ctx.clip();
        for (let i = 0; i < span * 1.5; i++) {
          const start = x - random() * (span - dx);
          const top = y + random() * dy * .8;
          const len = random() * dy * .6 + 12;
          const slant = jitter(.26) - 1;
          line([[start, top], [start + len * slant * .6, top + len * .54], [start + len * slant, top + len]],
            i % 4 === 0 ? shadow : snow + "91", .7 + random() * 2.1);
        }
        ctx.restore();
        line(edge, shadow, 2.7);
        for (let i = 0; i < span * .55; i++) {
          const distance = random();
          const start = x + distance * dx + random() * span * .42;
          const top = y + distance * dy;
          const len = random() * dy * .27 + 7;
          const slant = -.35 - random() * .65;
          const end = start + slant * len;
          fill([[start, top], [end + 1, top + len], [end + random() * 6, top + len * .83]], i % 3 ? rock : shadow);
        }
      }
      // Snow spurs on the sunlit side.
      for (const [x, y, extent] of [[4, 5, 148], [38, 45, 127], [99, 81, 71], [196, 126, 58]]) {
        for (let i = 0; i < 23; i++) {
          const start = random() * extent * .7;
          const len = random() * (extent - start);
          const a = x + start * .72 + jitter(14);
          const b = y + start;
          const dx = len * (.8 + jitter(.38));
          line([[a, b], [a + dx * .65, b + len * .51], [a + dx * .79, b + len * .8], [a + dx, b + len]],
            i % 3 ? rock + "9e" : shadow, random() * 2.9 + .7);
        }
      }
      fill(boundary, gradient(0, 70, 0, 204, [0, mist + "00"], [.68, mist + "90"], [1, mist]));
      line(skyline, rock, 2.4);
      ctx.restore();
    }
    mountain(1010, 66, .91, -1);
    mountain(451, 32, 1, 1);

    // A valley opening onto a narrow lake.
    const lake = gradient(0, 236, 0, 376, [0, snow], [.46, mist], [1, paper]);
    ctx.fillStyle = lake;
    ctx.fillRect(305, 236, 860, 160);
    for (let i = 0; i < 190; i++) {
      const x = random() * 640 + 395;
      const y = 241 + random() * 120;
      const w = 7 + random() * 66;
      const paint = Math.abs(x - 751) < 53 && i % 3 ? "#fbaa68ae" : (i % 3 ? snow : rock + "78");
      fill([[x - w, y], [x, y - random() * 3], [x + w * .68, y]], paint);
    }

    function pine(x, y, h, color) {
      const w = h * (.11 + random() * .1);
      const layers = h < 30 ? 5 : 11;
      const top = y - h;
      const outline = [[x, top]];
      for (const side of [1, -1]) {
        const boughs = [];
        for (let i = 1; i <= layers; i++) {
          const t = i / layers;
          const spread = w * (.24 + .76 * t) * (1 + jitter(.24)) * side;
          const base = top + .9 * h * t;
          boughs.push([x + spread * .32, base - h * .115]);
          if (h > 35) boughs.push([x + spread * .78, base - h * .057], [x + spread * .65, base - h * .067]);
          boughs.push([x + spread, base], [x + spread * .24, base - h * .041]);
        }
        outline.push(...(side === 1 ? boughs : boughs.reverse()));
        if (side === 1) outline.push([x + w * .07, y], [x - w * .07, y]);
      }
      fill(outline, color);
    }

    function slope(points, height, layer, bottom) {
      const ridge = rough(points, .046);
      const color = forest[layer];
      const first = points[0][0];
      const last = points.at(-1)[0];
      const land = [...ridge, [last, bottom], [first, bottom]];
      fill(land, gradient(0, Math.min(...points.map(p => p[1])), 0, bottom,
        [0, color], [.45, color], [1, layer < 3 ? mist : color]));
      ctx.save();
      ctx.clip();
      for (let j = first; j < last; j += 5) {
        const phase = Math.sin(j * 23) * 4;
        const start = bottom - 90 + phase * 14;
        const length = 40 + phase * 7;
        line([[j, start], [j - 18 + phase, start + length]], snow + "26", 1.7);
      }
      ctx.restore();
      for (let i = 1; i < ridge.length; i++) {
        const [x, y] = ridge[i - 1];
        const [x2, y2] = ridge[i];
        for (let u = x; u < x2; u += Math.max(1.5, height * .09)) {
          const t = (u - x) / (x2 - x);
          const size = height * (.25 + .75 * random()) * (.9 + .25 * Math.sin(u / 29)) * Math.min(1, (u - first) / 85, (last - u) / 85);
          pine(u, y + t * (y2 - y) + size * .25, size, color);
        }
      }
    }
    slope([[0, 154], [221, 140], [395, 163], [526, 193], [635, 188], [803, 241]], 16, 0, 245);
    slope([[552, 246], [667, 224], [808, 209], [954, 156], [1111, 187], [1234, 122], [1440, 171]], 20, 1, 248);
    slope([[0, 189], [198, 162], [333, 191], [489, 215], [590, 242], [728, 261]], 29, 1, 262);
    slope([[800, 269], [941, 227], [1070, 212], [1240, 166], [1440, 139]], 37, 2, 270);
    slope([[0, 190], [189, 214], [339, 235], [431, 269], [632, 289]], 44, 2, 290);
    slope([[836, 302], [935, 287], [1078, 243], [1185, 222], [1320, 234], [1440, 204]], 52, 3, 303);
    slope([[0, 211], [151, 247], [255, 268], [399, 295], [561, 324]], 78, 3, 326);
    slope([[750, 386], [1001, 314], [1107, 291], [1253, 249], [1440, 240]], 100, 4, 409);
    slope([[0, 254], [132, 279], [251, 298], [396, 332], [703, 369]], 98, 4, 415);
    for (const [x, y, h] of [[117, 317, 115], [182, 323, 173], [207, 313, 132], [283, 334, 137],
      [350, 349, 93], [1097, 331, 128], [1184, 319, 170], [1213, 316, 128], [1283, 307, 162]]) {
      pine(x, y, h, forest[4]);
    }

    // Feather the silhouette into the surrounding page on all four sides.
    ctx.save();
    ctx.globalCompositeOperation = "destination-in";
    ctx.translate(W / 2, 159);
    ctx.scale(716, 254);
    const mask = ctx.createRadialGradient(0, 0, .58, 0, 0, 1);
    mask.addColorStop(0, "#fff");
    mask.addColorStop(.43, "#fffffff5");
    mask.addColorStop(.7, "#ffffff9e");
    mask.addColorStop(1, "#ffffff00");
    ctx.fillStyle = mask;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
    ctx.save();
    ctx.globalCompositeOperation = "destination-in";
    ctx.fillStyle = gradient(0, 0, W, 0, [0, "#fff0"], [.06, "#fff6"], [.15, "#fff"], [.85, "#fff"], [.94, "#fff6"], [1, "#fff0"]);
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = gradient(0, 0, 0, H, [0, "#fff0"], [.08, "#fff"], [.69, "#fff"], [.8, "#fffc"], [.94, "#fff3"], [1, "#fff0"]);
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  draw();
  new MutationObserver(draw).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
})();
