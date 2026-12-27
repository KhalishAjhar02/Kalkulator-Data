// ---- Data ----------------------------------------------------------
  // Semua kecepatan dalam MB/s. theo = batas protokol, prac = perkiraan di lapangan.
  // Daftar generasi USB dipakai bersama oleh port dan kabel, dipisah per jenis konektor.
  const USB = {
    A: [
      { id: 'a11',   name: 'USB 1.1 (12 Mbps)',                        theo: 1.5,  prac: 1 },
      { id: 'a20',   name: 'USB 2.0 (480 Mbps)',                       theo: 60,   prac: 38 },
      { id: 'a30',   name: 'USB 3.0 / 3.1 Gen 1 / 3.2 Gen 1 (5 Gbps)', theo: 625,  prac: 420 },
      { id: 'a31',   name: 'USB 3.1 Gen 2 / 3.2 Gen 2 (10 Gbps)',      theo: 1250, prac: 950 }
    ],
    C: [
      { id: 'c20',   name: 'USB 2.0 (480 Mbps)',                       theo: 60,   prac: 38 },
      { id: 'c32g1', name: 'USB 3.2 Gen 1 (5 Gbps)',                   theo: 625,  prac: 420 },
      { id: 'c32g2', name: 'USB 3.2 Gen 2 (10 Gbps)',                  theo: 1250, prac: 950 },
      { id: 'c32x2', name: 'USB 3.2 Gen 2x2 (20 Gbps)',                theo: 2500, prac: 1900 },
      { id: 'c4',    name: 'USB4 / Thunderbolt 3 & 4 (40 Gbps)',       theo: 5000, prac: 3000 }
    ]
  };
  const CONN_NAME = { A: 'USB Type-A', C: 'USB Type-C' };
  const USB_ALL = [].concat(
    USB.A.map(x => Object.assign({ conn: 'A' }, x)),
    USB.C.map(x => Object.assign({ conn: 'C' }, x))
  );

  // HDD: kecepatan media tergantung RPM, dibatasi antarmuka SATA (ifPrac).
  const HDD_CLASS = { 5400: { r: 105, w: 100 }, 7200: { r: 160, w: 150 } };
  const STORAGE = [
    { id: 'hdd1',  group: 'HDD (SATA)', name: 'HDD – SATA I (1,5 Gbps)',  hdd: true, theo: 150, ifPrac: 130 },
    { id: 'hdd2',  group: 'HDD (SATA)', name: 'HDD – SATA II (3 Gbps)',   hdd: true, theo: 300, ifPrac: 270 },
    { id: 'hdd3',  group: 'HDD (SATA)', name: 'HDD – SATA III (6 Gbps)',  hdd: true, theo: 600, ifPrac: 540 },
    { id: 'sata',  group: 'SSD',        name: 'SSD M.2 SATA',             theo: 600,   r: 540,   w: 500 },
    { id: 'nv3',   group: 'SSD',        name: 'SSD M.2 NVMe PCIe Gen 3 x4', theo: 3938,  r: 3400,  w: 3000 },
    { id: 'nv4',   group: 'SSD',        name: 'SSD M.2 NVMe PCIe Gen 4 x4', theo: 7877,  r: 7000,  w: 6500 },
    { id: 'nv5',   group: 'SSD',        name: 'SSD M.2 NVMe PCIe Gen 5 x4', theo: 15754, r: 12000, w: 11000 }
  ];

  // ---- Elemen --------------------------------------------------------
  const $ = id => document.getElementById(id);
  const el = {
    src: $('src'), dst: $('dst'),
    portConn: $('portConn'), portGen: $('portGen'),
    cableConn: $('cableConn'), cableGen: $('cableGen'),
    srcRpm: $('srcRpm'), dstRpm: $('dstRpm'),
    srcRpmWrap: $('srcRpmWrap'), dstRpmWrap: $('dstRpmWrap'),
    size: $('size'), unit: $('unit'), kind: $('kind'),
    time: $('time'), speed: $('speed'), verdict: $('verdict'),
    stages: $('stages'), factorNote: $('factorNote')
  };

  const byId = (list, id) => list.find(x => x.id === id);
  const mode = () => document.querySelector('input[name="mode"]:checked').value;

  function fillStorage(select, defaultId) {
    const groups = {};
    STORAGE.forEach(it => { (groups[it.group] = groups[it.group] || []).push(it); });
    Object.keys(groups).forEach(g => {
      const og = document.createElement('optgroup');
      og.label = g;
      groups[g].forEach(it => {
        const o = document.createElement('option');
        o.value = it.id;
        o.textContent = it.name;
        if (it.id === defaultId) o.selected = true;
        og.appendChild(o);
      });
      select.appendChild(og);
    });
  }

  // Isi pilihan generasi sesuai jenis konektor (Type-A atau Type-C).
  // prev = kecepatan pilihan sebelumnya: pilihan baru otomatis diambil yang paling dekat.
  // def  = id generasi awal bila belum ada pilihan sebelumnya.
  function fillGen(select, conn, opts) {
    const list = USB[conn];
    let pick = list[0];
    if (opts && opts.prev) {
      const dist = x => Math.abs(Math.log(x.prac / opts.prev));
      pick = list.reduce((a, b) => (dist(b) < dist(a) ? b : a));
    } else if (opts && opts.def) {
      pick = byId(list, opts.def) || list[0];
    }
    select.innerHTML = '';
    list.forEach(it => {
      const o = document.createElement('option');
      o.value = it.id;
      o.textContent = it.name;
      if (it.id === pick.id) o.selected = true;
      select.appendChild(o);
    });
  }

  function onConnChange(connSel, genSel) {
    const current = byId(USB_ALL, genSel.value);
    fillGen(genSel, connSel.value, { prev: current ? current.prac : null });
    render();
  }

  fillStorage(el.src, 'hdd3');
  fillStorage(el.dst, 'nv4');
  fillGen(el.portGen, 'A', { def: 'a30' });
  fillGen(el.cableGen, 'A', { def: 'a30' });

  // ---- Perhitungan ---------------------------------------------------
  function storageSpeed(s, dir, m, rpm) {
    if (m === 'theo') return s.theo;
    if (s.hdd) {
      const media = HDD_CLASS[rpm][dir === 'read' ? 'r' : 'w'];
      return Math.min(media, s.ifPrac);
    }
    return dir === 'read' ? s.r : s.w;
  }

  const nf = (n) => {
    const d = n < 10 && n % 1 !== 0 ? 1 : 0;
    return n.toLocaleString('id-ID', { maximumFractionDigits: d, minimumFractionDigits: 0 });
  };

  function formatTime(totalSec) {
    if (!isFinite(totalSec) || totalSec <= 0) return '0 detik';
    if (totalSec < 1) return 'kurang dari 1 detik';
    let s = Math.round(totalSec);
    const d = Math.floor(s / 86400); s -= d * 86400;
    const h = Math.floor(s / 3600);  s -= h * 3600;
    const m = Math.floor(s / 60);    s -= m * 60;
    const parts = [];
    if (d) parts.push(d + ' hari');
    if (h) parts.push(h + ' jam');
    if (m) parts.push(m + ' menit');
    if (s && !d) parts.push(s + ' detik');
    return parts.join(' ');
  }

  function render() {
    const m = mode();
    const src = byId(STORAGE, el.src.value);
    const dst = byId(STORAGE, el.dst.value);
    const port = byId(USB_ALL, el.portGen.value);
    const cable = byId(USB_ALL, el.cableGen.value);
    const usbSpeed = u => (m === 'theo' ? u.theo : u.prac);

    el.srcRpmWrap.classList.toggle('show', !!src.hdd && m === 'prac');
    el.dstRpmWrap.classList.toggle('show', !!dst.hdd && m === 'prac');

    const stages = [
      { label: 'Baca dari sumber', sub: src.name, speed: storageSpeed(src, 'read', m, el.srcRpm.value) },
      { label: 'Port PC / laptop', sub: CONN_NAME[port.conn] + ' · ' + port.name, speed: usbSpeed(port) },
      { label: 'Kabel',            sub: CONN_NAME[cable.conn] + ' · ' + cable.name, speed: usbSpeed(cable) },
      { label: 'Tulis ke tujuan',  sub: dst.name, speed: storageSpeed(dst, 'write', m, el.dstRpm.value) }
    ];

    const slowest = Math.min(...stages.map(s => s.speed));
    const limiting = stages.filter(s => s.speed <= slowest * 1.001);
    const others = stages.filter(s => !limiting.includes(s));
    const factor = m === 'prac' ? parseFloat(el.kind.value) : 1;
    const effective = slowest * factor;

    const sizeVal = parseFloat(el.size.value);
    const sizeMB = (isFinite(sizeVal) && sizeVal > 0) ? sizeVal * parseFloat(el.unit.value) : 0;

    el.time.textContent = sizeMB > 0 ? formatTime(sizeMB / effective) : 'Isi ukuran data';
    el.speed.innerHTML = nf(effective) + ' <span>MB/s</span> · ' + nf(effective * 8) + ' <span>Mbps</span>';

    // Kesimpulan penghambat
    if (others.length === 0) {
      el.verdict.textContent = 'Semua bagian berkecepatan sama, jadi tidak ada yang bisa ditingkatkan sendirian.';
    } else {
      const names = limiting.map(s => s.label.toLowerCase()).join(' dan ');
      const next = Math.min(...others.map(s => s.speed));
      el.verdict.textContent = 'Yang membatasi: ' + names + ' (' + nf(slowest) + ' MB/s). ' +
        'Bagian lain mampu sampai ' + nf(next) + ' MB/s, jadi itulah laju tertinggi bila yang membatasi diganti.';
    }

    // Bar per bagian, skala linear terhadap yang tercepat
    const top = Math.max(...stages.map(s => s.speed));
    el.stages.innerHTML = '';
    stages.forEach(s => {
      const li = document.createElement('li');
      const isLimit = limiting.includes(s);
      li.className = 'stage' + (isLimit ? ' limit' : '');
      const pct = Math.max(1, (s.speed / top) * 100);
      li.innerHTML =
        '<div class="name"></div><div class="val"></div>' +
        '<div class="track"><div class="fill"></div></div>';
      const name = li.querySelector('.name');
      name.textContent = s.label;
      if (isLimit && others.length) {
        const tag = document.createElement('span');
        tag.className = 'tag';
        tag.textContent = 'Penghambat';
        name.appendChild(tag);
      }
      const small = document.createElement('small');
      small.textContent = s.sub;
      name.appendChild(small);
      li.querySelector('.val').textContent = nf(s.speed) + ' MB/s';
      li.querySelector('.fill').style.width = pct + '%';
      el.stages.appendChild(li);
    });

    el.factorNote.textContent = factor < 1
      ? 'Jenis data mengalikan kecepatan akhir dengan ' + String(factor).replace('.', ',') + ' (overhead file kecil dan banyak operasi).'
      : (m === 'theo' ? 'Mode teoretis tidak memakai pengali jenis data.' : 'File besar berurutan dihitung tanpa pengurangan overhead.');
  }

  ['src', 'dst', 'portGen', 'cableGen', 'srcRpm', 'dstRpm', 'size', 'unit', 'kind'].forEach(id => {
    el[id].addEventListener('input', render);
    el[id].addEventListener('change', render);
  });
  el.portConn.addEventListener('change', () => onConnChange(el.portConn, el.portGen));
  el.cableConn.addEventListener('change', () => onConnChange(el.cableConn, el.cableGen));
  document.querySelectorAll('input[name="mode"]').forEach(r => r.addEventListener('change', render));
  render();

  // ---- Navbar: pindah halaman lewat hash (#transfer / #download / #video) ----
  (function () {
    const views = { transfer: document.getElementById('view-transfer'), download: document.getElementById('view-download'), video: document.getElementById('view-video') };
    const links = { transfer: document.getElementById('nav-transfer'), download: document.getElementById('nav-download'), video: document.getElementById('nav-video') };
    const titles = { transfer: 'Kalkulator Transfer Data', download: 'Kalkulator Durasi Download', video: 'Kalkulator Kapasitas Video' };
    function show() {
      const h = location.hash;
      const key = h === '#download' ? 'download' : h === '#video' ? 'video' : 'transfer';
      Object.keys(views).forEach(k => {
        views[k].hidden = k !== key;
        if (k === key) links[k].setAttribute('aria-current', 'page'); else links[k].removeAttribute('aria-current');
      });
      document.title = titles[key] + ' | Kalkulator Data';
      document.body.dataset.page = key;
      window.scrollTo(0, 0);
    }
    window.addEventListener('hashchange', show);
    show();
  })();

  // ---- Durasi Download ----
  (function () {
    const $ = id => document.getElementById(id);

    function hitungDurasi() {
      const fileSizeInput = parseFloat($('dlFileSize').value);
      const fileUnit = $('dlFileUnit').value;
      const speedInput = parseFloat($('dlSpeed').value);
      const speedUnit = $('dlSpeedUnit').value;
      const efficiency = parseFloat($('dlEfficiency').value) || 100;

      const resultBox = $('dlResult');
      const timeResult = $('dlTime');
      const detailResult = $('dlDetail');
      const finishResult = $('dlFinish');

      if (isNaN(fileSizeInput) || isNaN(speedInput) || fileSizeInput <= 0 || speedInput <= 0) {
        resultBox.classList.add('show');
        finishResult.textContent = '';
        timeResult.textContent = 'Data belum lengkap';
        timeResult.style.color = 'var(--bad)';
        detailResult.textContent = 'Isi ukuran file dan kecepatan internet dengan angka yang valid.';
        return;
      }

      // Konversi ukuran file ke MB
      let fileSizeMB;
      switch (fileUnit) {
        case 'KB': fileSizeMB = fileSizeInput / 1024; break;
        case 'GB': fileSizeMB = fileSizeInput * 1024; break;
        default: fileSizeMB = fileSizeInput;
      }

      // Konversi kecepatan ke MB/s
      let speedMBps;
      switch (speedUnit) {
        case 'Mbps': speedMBps = speedInput / 8; break;
        case 'Kbps': speedMBps = (speedInput / 1024) / 8; break;
        default: speedMBps = speedInput;
      }

      const effectiveSpeed = speedMBps * (efficiency / 100);

      if (effectiveSpeed <= 0) {
        resultBox.classList.add('show');
        finishResult.textContent = '';
        timeResult.style.color = 'var(--bad)';
        timeResult.textContent = 'Tidak valid';
        detailResult.textContent = 'Kecepatan efektif nol, cek input kembali.';
        return;
      }

      const totalSeconds = fileSizeMB / effectiveSpeed;

      let displayTime;
      if (totalSeconds < 60) {
        displayTime = totalSeconds.toFixed(1) + ' detik';
      } else if (totalSeconds < 3600) {
        const menit = Math.floor(totalSeconds / 60);
        const detik = Math.round(totalSeconds % 60);
        displayTime = menit + ' menit ' + detik + ' detik';
      } else {
        const jam = Math.floor(totalSeconds / 3600);
        const menit = Math.round((totalSeconds % 3600) / 60);
        displayTime = jam + ' jam ' + menit + ' menit';
      }

      // Jam selesai = jam sekarang + durasi (jam lokal perangkat, sama dengan jam di navbar)
      const now = new Date();
      const finishAt = new Date(now.getTime() + totalSeconds * 1000);
      const sameDay = finishAt.toDateString() === now.toDateString();
      const tanggal = sameDay ? '' : finishAt.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'short' }) + ' ';
      const jamSelesai = finishAt.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
      finishResult.textContent = 'Selesai ' + tanggal + 'pukul ' + jamSelesai;

      timeResult.style.color = 'var(--ok)';
      timeResult.textContent = displayTime;
      detailResult.textContent = '';
      resultBox.classList.add('show');
    }

    $('dlCalc').addEventListener('click', hitungDurasi);
    ['dlFileSize', 'dlSpeed', 'dlEfficiency'].forEach(id => {
      $(id).addEventListener('keydown', e => { if (e.key === 'Enter') hitungDurasi(); });
    });

    function updateClock() {
      const now = new Date();
      const p = n => String(n).padStart(2, '0');
      $('dlClock').textContent = p(now.getHours()) + ':' + p(now.getMinutes()) + ':' + p(now.getSeconds());
    }
    setInterval(updateClock, 1000);
    updateClock();
  })();
// ---- Kalkulator Kapasitas Video (digabung; state & fungsi dibungkus IIFE) ----
(function () {
  // Bitrate rata-rata per kualitas (dipakai secara internal, tidak ditampilkan).
  const PRESETS = [
    { label: "360p",          bitrate: 0.7,  color: "#94a3b8" },
    { label: "480p",          bitrate: 1.2,  color: "#38bdf8" },
    { label: "720p HD",       bitrate: 2.5,  color: "#19c3a6" },
    { label: "1080p Full HD", bitrate: 5,    color: "#6d5efc" },
    { label: "1440p 2K",      bitrate: 9,    color: "#f59e0b" },
    { label: "2160p 4K",      bitrate: 16,   color: "#ff5d8f" }
  ];

  let selected = 3; // default 1080p
  const $ = id => document.getElementById(id);

  function seconds() {
    const v = id => {
      const n = parseFloat($(id).value);
      return isFinite(n) && n > 0 ? n : 0;
    };
    return v("durJam") * 3600 + v("durMenit") * 60 + v("durDetik");
  }
  function fmtAngka(n, d = 2) {
    return n.toLocaleString("id-ID", { maximumFractionDigits: d });
  }
  // 1 GB = 1000 MB
  function fmtUkuran(mb) {
    return mb >= 1000 ? fmtAngka(mb / 1000) + " GB" : fmtAngka(mb, 1) + " MB";
  }
  function fmtDurasi(sec) {
    sec = Math.round(sec);
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    const parts = [];
    if (h) parts.push(h + " jam");
    if (m) parts.push(m + " menit");
    if (s || !parts.length) parts.push(s + " detik");
    return parts.join(" ");
  }
  function mbOf(p, sec) {
    return p.bitrate * sec / 8;
  }

  function buildChips() {
    $("chips").innerHTML = PRESETS.map((p, i) =>
      `<button class="chip" type="button" data-i="${i}" style="--c:${p.color}" aria-pressed="false">` +
      `<span class="dot"></span>${p.label}</button>`
    ).join("");
    $("chips").addEventListener("click", e => {
      const btn = e.target.closest(".chip");
      if (!btn) return;
      selected = parseInt(btn.dataset.i, 10);
      render();
    });
  }

  function render() {
    const sec = seconds();
    const p = PRESETS[selected];

    document.querySelectorAll("#view-video .chip").forEach((btn, i) => {
      btn.setAttribute("aria-pressed", String(i === selected));
    });

    const hasil = $("hasil");
    if (!sec) {
      hasil.innerHTML = '<p class="meta">Masukkan durasi video untuk melihat perkiraan.</p>';
    } else {
      const mb = mbOf(p, sec);
      const maxMb = mbOf(PRESETS[PRESETS.length - 1], sec);
      const pct = Math.max(4, Math.round(mb / maxMb * 100));
      hasil.innerHTML =
        `<div class="big">${fmtUkuran(mb)}</div>` +
        `<div class="meta">${p.label} · durasi ${fmtDurasi(sec)}</div>` +
        `<div class="bar"><span style="width:${pct}%"></span></div>` +
        `<div class="meta" style="font-size:12px;margin-top:6px">Bar dibandingkan dengan 4K untuk durasi yang sama</div>`;
    }

    $("tabel").innerHTML = PRESETS.map((q, i) => {
      const mb = mbOf(q, sec);
      const perMenit = fmtUkuran(q.bitrate * 60 / 8);
      return `<tr class="${i === selected ? "active" : ""}" style="--c:${q.color}">` +
        `<td><span class="dot"></span>${q.label}</td>` +
        `<td>${sec ? fmtUkuran(mb) : "—"}</td>` +
        `<td>${perMenit}</td></tr>`;
    }).join("");
  }

  buildChips();
  document.querySelectorAll("#view-video input").forEach(el => {
    el.addEventListener("input", render);
  });
  render();
})();
