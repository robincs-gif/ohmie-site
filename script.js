/* Ohmie site: vanilla JS
   (index.html's inline <script> in <head> marks <html class="js">, and adds "scenes" when Ohmie's scenes can run:
       IntersectionObserver is there and motion is allowed. Without either class every scene is a still picture and
       the header badge simply shows.)
   0.  Campaign attribution stamped onto every App Store link
   0b. App Store clicks captured to PostHog (Site.appStoreClicked)
   1.  Header: a rule under it once the page has scrolled; its App Store badge shows only while no other
       App Store button is on screen
   2.  Subjects strip: an arrow at each end that has more, when the line is wider than the screen
   3.  "New in" card: its notes collapse behind a <details> on phones only
   4.  Motion: a row's phone plays when its row scrolls in, then idles (styles.css "motion"); the sky fades in
       behind the walk
   5.  Ohmie's scenes: the app's own Ohmie file, played in the page's art boxes
   6.  The Android wait list: its place on an Android phone, and the sign-up */

(function () {
  'use strict';

  /* ---------- 0. campaign attribution on store links ----------
     Apple reads ?ct= off an App Store URL and reports those installs
     under that name in App Store Connect. Ad traffic arrives carrying a
     utm tag, so pass it straight through; organic visits fall back to
     "ohmie_site". pt= is the provider token Apple needs to credit ct=.
     Without this every install sourced from this page is
     unattributed, which makes paid spend unreadable.

     Runs first on purpose: if a later block throws, attribution has
     already been applied. */
  (function tagStoreLinks() {
    var qs = new URLSearchParams(window.location.search);
    var raw = qs.get('ct') || qs.get('utm_campaign') || qs.get('utm_source') || 'ohmie_site';
    var token = raw.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40) || 'ohmie_site';
    document.querySelectorAll('a[href*="apps.apple.com"]').forEach(function (a) {
      var href = a.getAttribute('href');
      // Product page only. The subscription-management link must stay bare.
      if (!href || href.indexOf('/app/') === -1 || href.indexOf('ct=') !== -1) return;
      a.setAttribute('href', href + (href.indexOf('?') === -1 ? '?' : '&') +
                             'pt=128075266&ct=' + token + '&mt=8');
    });
  })();

  /* ---------- 0b. App Store click analytics ----------
     One delegated listener covers every store link. Fires
     Site.appStoreClicked with the link's data-placement; posthog-js
     queues the event and flushes it via sendBeacon on pagehide, so
     navigation is never blocked and the event is not lost. */
  document.addEventListener('click', function (e) {
    if (!window.posthog || typeof posthog.capture !== 'function') return;
    var t = e.target;
    var link = t && t.closest ? t.closest('a[href*="apps.apple.com"]') : null;
    if (!link) return;
    posthog.capture('Site.appStoreClicked', {
      placement: link.getAttribute('data-placement') || 'unknown'
    });
  });

  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- 1. header ----------
     A rule appears under the header once the page has moved. The header's App Store badge (#headerCta; styles.css
     hides it under html.js) shows only while no other App Store button is on screen: the hero's buttons, the walk's
     badge, the offer's buttons, the ending's badge. Whatever is under the header itself counts as off screen. On
     phones the name sits centred until the badge arrives (.has-cta moves it left). Without IntersectionObserver
     the badge simply shows. */
  var header = document.getElementById('siteHeader');
  var headerCta = document.getElementById('headerCta');
  if (header) {
    var ruled = false;
    var rule = function () {
      var on = window.scrollY > 4;
      if (on !== ruled) { ruled = on; header.classList.toggle('is-scrolled', on); }
    };
    window.addEventListener('scroll', rule, { passive: true });
    rule();
  }
  if (header && headerCta) {
    var others = Array.prototype.slice.call(document.querySelectorAll('#heroCta, .journey-head .store-badge, .plan-cta, [data-placement="final_cta"]'));
    var showBadge = function (show) {
      headerCta.classList.toggle('is-visible', show);
      header.classList.toggle('has-cta', show);
    };
    if (others.length && 'IntersectionObserver' in window) {
      var onScreen = others.map(function (el) { return el.id === 'heroCta'; });   /* the page opens on the hero */
      others.forEach(function (el, i) {
        new IntersectionObserver(function (es) {
          onScreen[i] = es[es.length - 1].isIntersecting;
          showBadge(onScreen.indexOf(true) === -1);
        }, { rootMargin: '-' + header.offsetHeight + 'px 0px 0px 0px' }).observe(el);
      });
    } else {
      showBadge(true);
    }
  }

  /* ---------- 2. subjects strip ----------
     If the line of subjects is wider than the screen it scrolls sideways. An arrow shows at each end that has
     more and moves the line by most of its width. */
  var strip = document.querySelector('.strip-list');
  if (strip) {
    var arrow = function (dir) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'strip-arrow ' + (dir < 0 ? 'strip-prev' : 'strip-next');
      b.hidden = true;
      b.setAttribute('aria-label', dir < 0 ? 'Earlier subjects' : 'More subjects');
      b.innerHTML = '<svg viewBox="0 0 12 18" aria-hidden="true" focusable="false"><path d="' + (dir < 0 ? 'M9.5 2 3 9l6.5 7' : 'M2.5 2 9 9l-6.5 7') + '" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
      b.addEventListener('click', function () { strip.scrollBy({ left: dir * strip.clientWidth * 0.7, behavior: reduceMotion ? 'auto' : 'smooth' }); });
      strip.parentNode.appendChild(b);
      return b;
    };
    var prev = arrow(-1), next = arrow(1);
    var arrows = function () {
      prev.hidden = strip.scrollLeft < 8;
      next.hidden = strip.scrollLeft > strip.scrollWidth - strip.clientWidth - 8;
    };
    strip.addEventListener('scroll', arrows, { passive: true });
    window.addEventListener('resize', arrows);
    arrows();
  }

  /* ---------- 3. "New in" card ----------
     Its notes sit behind a <details> on phones, closed until tapped; from 60rem up the summary is hidden by CSS
     and the details stays open. The HTML ships it open, so with JS off every note is visible. */
  var newDetails = document.querySelector('.new-details');
  if (newDetails && 'matchMedia' in window) {
    var wide = window.matchMedia('(min-width: 60rem)');
    var syncNew = function () { newDetails.open = wide.matches; };
    syncNew();
    if (wide.addEventListener) wide.addEventListener('change', syncNew);
    else if (wide.addListener) wide.addListener(syncNew);
  }

  /* ---------- 4. motion ----------
     styles.css "motion". Each stage is marked .is-seen the first time a third of it is on screen, which starts its
     art and pops its icons, and .is-away while it is off screen, which pauses its idle loop. html.motion turns on
     the poses before entry, so without this block (no IntersectionObserver, reduced motion, an earlier error) every
     picture and icon simply stays where it is.
     The sky: the pale tint behind the rows and the walk goes from clear to full as the top of the walk travels up
     the screen, and back again on the way up. */
  if (!reduceMotion && 'IntersectionObserver' in window) {
    document.documentElement.classList.add('motion');
    var stages = Array.prototype.slice.call(document.querySelectorAll('.row-art-phone, .check-col, .review-track'));
    if (stages.length) {
      var stageWatch = new IntersectionObserver(function (es) {
        es.forEach(function (e) {
          if (e.isIntersecting && e.intersectionRatio >= 0.3) e.target.classList.add('is-seen');
          e.target.classList.toggle('is-away', !e.isIntersecting);
        });
      }, { threshold: [0, 0.3] });
      stages.forEach(function (s) { stageWatch.observe(s); });
    }
    var sky = document.querySelector('.sky');
    var walk = document.getElementById('journey');
    if (sky && walk) {
      var skyQueued = false;
      var setSky = function () {
        skyQueued = false;
        var vh = window.innerHeight;
        var p = (vh - walk.getBoundingClientRect().top) / vh;
        sky.style.setProperty('--sky', Math.max(0, Math.min(1, p)).toFixed(3));
      };
      var askSky = function () { if (!skyQueued) { skyQueued = true; requestAnimationFrame(setSky); } };
      window.addEventListener('scroll', askSky, { passive: true });
      window.addEventListener('resize', askSky);
      setSky();
    }
  }
})();

/* ---------- 5. Ohmie's scenes ----------
   Every .scene[data-play] is the app's own Ohmie: the Rive file the app ships for its lessons, copied byte for
   byte (FILE below), drawn into the scene's canvas. Nothing is redrawn or exported for the page. A scene's score
   (SCORES) says what he does over one round, by the second: which of the file's timelines play and when (his moves),
   when he blinks and talks, and where he stands on the scene's stage. He faces us the whole time: no spins, no turns
   to the side. Each frame his pose is built from nothing: the file's rest pose, his breathing, then every move that
   is on at that moment. So any moment can be drawn without the ones before it, a round can stop and go on again,
   and he never stands still.
   A scene's stage is a box in its own units (data-stage="600x740") that sits in the scene's box the way data-fit
   says: all of it shows unless it is "height" (the stage is as tall as the box and sits in its middle, so a box
   wider than the stage shows what lies past its sides too: the walk and the ending). The scene's other art (its
   svg) is drawn in the same units, so Ohmie and the things around him stay together at every size.
   With scenes on (html.scenes) a scene's canvas is empty until it starts and then plays (.is-live); its still
   picture is what shows instead without scripts, under reduced motion, or if the runtime or the file fails
   (.is-still). data-start says what starts a scene: "load" (the hero: with the page, at the moment its phone
   squashes, styles.css html.rv-burst) or "view" (a third of it on screen). Scenes never take pointer events, and
   each pauses while it is off screen or the tab is hidden. The runtime (about 95 KB of JS and 360 KB of wasm,
   gzipped) and the file are not in the first load: they are fetched after the window load event, when the browser
   is idle. */
(function () {
  'use strict';
  var root = document.documentElement;
  var els = Array.prototype.slice.call(document.querySelectorAll('.scene[data-play]'));
  if (!els.length || !root.classList.contains('scenes')) return;
  /* The app's OhmicDuolingoApp/Rive/ohmie_lesson.riv as Ohmie 2.0.5 ships it. A changed file gets a new name: a copy
     of the page cached before the change still finds the file it was written for under the old one. */
  var FILE = 'assets/rive/ohmie-2.0.5.riv';
  var FEET = [110, 250];        /* where his feet meet the ground on the file's 220 x 260 artboard */
  var TAU = Math.PI * 2;

  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function smooth(u) { return u * u * (3 - 2 * u); }
  /* 0 before a, 1 after b, eased between */
  function ramp(t, a, b) { return smooth(clamp01((t - a) / (b - a))); }
  /* a value that goes through [time, value] points, eased from each one to the next */
  function through(t, pts) {
    if (t <= pts[0][0]) return pts[0][1];
    for (var i = 1; i < pts.length; i++) {
      if (t <= pts[i][0]) return pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * ramp(t, pts[i - 1][0], pts[i][0]);
    }
    return pts[pts.length - 1][1];
  }
  /* a jump from a to b: 0 at both ends, 1 at the top, thrown and falling */
  function arc(t, a, b) { var u = clamp01((t - a) / (b - a)); return 4 * u * (1 - u); }
  /* the squash of a landing at time a: [wider, shorter] for about a third of a second */
  function land(t, a, much) {
    var u = (t - a) / 0.34;
    if (u <= 0 || u >= 1) return 0;
    return much * Math.sin(u * Math.PI) * (1 - u * 0.5);
  }

  /* Where the hop-along (the walk's scene) has him at second t: [x, how far off the ground, lean]. Four spots across
     what shows of the strip; he crosses from each to the next while JumpForJoy has him in the air, comes up from
     under the strip's edge at the start and drops back under it at the end. */
  var HOPS = [2.6, 6.4, 9.0], SPOTS = [0.15, 0.385, 0.615, 0.85];
  function hopAlong(t, L) {
    var wide = L.x1 - L.x0, x = L.x0 + SPOTS[0] * wide, up = 0, lean = 0, i, u;
    for (i = 0; i < HOPS.length; i++) {
      u = clamp01((t - HOPS[i]) / 0.52);
      x += (SPOTS[i + 1] - SPOTS[i]) * wide * smooth(u);
      up += 120 * u * (1 - u);
      lean += 6 * Math.sin(u * Math.PI);
    }
    return [x, up - 260 * (1 - ramp(t, 0, 0.14)) - 260 * ramp(t, 13.3, 13.5), lean];
  }

  /* ---- the scores ----
     round    seconds in one round
     intro    seconds played once before the first round (the hero's way out of the phone)
     moves    [start, timeline, options]: from, to (the part of the timeline to play, in its own seconds), speed,
              back (played backwards), hold (seconds on its last frame), loop (seconds to keep repeating it),
              fadeIn, fadeOut
     blinks   the seconds he blinks at;  talk  [from, to] spans his mouth moves
     stand    [x, y of his feet on the stage, size, lean in degrees, wider, taller], or a function of the second
              and of the part of the stage that shows
     also     what else moves with him: called with the second and the scene
     still    the second its still picture shows */
  var SCORES = {
    /* He jumps out of the phone and lands at its corner and waves. Then, round after round: a wave with a spark, a
       laugh, a jump for joy, a wink, a clap, a wave. */
    hero: {
      intro: 2.5, round: 7.8, still: 1.52,
      moves: [
        [0.08, 'HopIn', { from: 0.26 }], [1.0, 'Wave'],
        [2.6, 'ZapWave'], [4.0, 'Giggle'], [5.0, 'JumpForJoy'], [6.6, 'Cheer2'], [7.5, 'Clap'], [8.9, 'Wave']
      ],
      blinks: [2.4, 4.85, 8.75],
      stand: function (t) {
        var u = clamp01(t / 0.52), up = arc(t, 0, 0.52), q = land(t, 0.52, 0.16) + land(t, 5.72, 0.07), grow = smooth(u);
        return [300 + 192 * u, 610 + 102 * u - 150 * up, 0.3 + 0.54 * (1 - Math.pow(1 - u, 2.2)), -8 * (1 - grow), 1 + q, 1 - q];
      }
    },
    /* He takes out his breadboard and works at it until it runs; the lamp beside him lights, and he claps, cheers,
       dances, laughs and waves. When the lamp goes dark he is startled, and gets back to work. */
    fixes: {
      round: 15, still: 12.75,
      moves: [
        [0.4, 'Tinker'], [4.6, 'Clap'], [6.0, 'Cheer'], [7.0, 'Dance', { loop: 4, fadeOut: 0.2 }], [11.4, 'Giggle'],
        [12.4, 'Wave', { speed: 1.1 }], [13.75, 'Surprised']
      ],
      blinks: [4.45, 11.25],
      stand: function (t) { var q = land(t, 6.45, 0.08); return [222, 600, 1.72, 0, 1 + q, 1 - q]; },
      also: function (t, sc) {
        var on = ramp(t, 2.0, 2.25) * (1 - ramp(t, 13.5, 13.7));
        on *= 1 - 0.75 * (ramp(t, 13.05, 13.12) - ramp(t, 13.18, 13.26));   /* one flicker before it goes dark */
        setOpacity(sc, '.lamp-on', on);
      }
    },
    /* The subjects pop up around him one after another: he is surprised, claps, has a look, thinks, has the idea,
       jumps for joy and hums along while they sway; then they tuck away again. */
    path: {
      round: 15, still: 8.07,
      moves: [
        [0.5, 'Surprised'], [1.7, 'Clap'], [3.1, 'LookAround', { speed: 1.25 }], [4.9, 'Think'], [7.4, 'Idea', { hold: 0.1 }],
        [8.55, 'JumpForJoy'], [10.1, 'Hum', { fadeOut: 0.2 }], [14.15, 'Giggle']
      ],
      blinks: [4.75, 10.0],
      stand: function (t) { var q = land(t, 9.42, 0.09); return [360, 676, 1.6, 0, 1 + q, 1 - q]; },
      also: function (t, sc) {
        var tiles = part(sc, '.tile'), i, n = tiles.length;
        for (i = 0; i < n; i++) {
          var a = 0.55 + i * 0.55, pop = clamp01((t - a) / 0.32), away = ramp(t, 13.7 + i * 0.06, 14.1 + i * 0.06);
          var s = (pop < 1 ? 1 + 0.22 * Math.sin(pop * Math.PI) - (1 - pop) * (1 - pop) : 1) * (1 - away);
          var hop = 20 * arc(t, 8.7 + i * 0.13, 9.2 + i * 0.13) + (t > 10.2 && t < 13.7 ? 5 * Math.sin((t - 10.2) * TAU / 2 + i * 0.9) * ramp(t, 10.2, 10.7) * (1 - ramp(t, 13.3, 13.7)) : 0);
          tiles[i].style.transform = 'translateY(' + (-hop).toFixed(2) + 'px) scale(' + Math.max(0, s).toFixed(3) + ')';
        }
      }
    },
    /* The hop-along: he pops up at the left of the strip and waves, hops across it in three jumps with a look about
       and a laugh on the way, claps, waves goodbye and drops out of sight. Where he lands depends on how much of the
       strip shows. */
    walk: {
      round: 15, still: 1.35,
      moves: [
        [0, 'HopIn'], [1.0, 'Wave'], [2.4, 'JumpForJoy'], [4.0, 'LookAround'], [6.2, 'JumpForJoy'], [7.8, 'Giggle'],
        [8.8, 'JumpForJoy'], [10.4, 'Clap'], [11.8, 'Wave'], [13.0, 'HopIn', { back: true, speed: 1.6, hold: 2 }]
      ],
      blinks: [3.85, 7.65, 10.25],
      stand: function (t, L) { var p = hopAlong(t, L); return [p[0], 356 - p[1], 1.28, p[2]]; },
      also: function (t, sc) {
        var p = hopAlong(t, sc.L), there = ramp(t, 0.15, 0.45) * (1 - ramp(t, 13.05, 13.3)), small = 1 - Math.min(0.5, Math.max(0, p[1]) / 90);
        part(sc, '.walk-shade').forEach(function (e) {
          e.setAttribute('cx', p[0].toFixed(1)); e.setAttribute('rx', (84 * small).toFixed(1)); e.style.opacity = (there * small).toFixed(3);
        });
      }
    },
    /* On the navy band: he powers up, points at the button and says so, winks, looks about, charges up and waves a
       spark at us. */
    band: {
      round: 10, still: 2.88,
      moves: [
        [0, 'PoweredUp', { loop: 2.2, fadeOut: 0.15 }], [2.3, 'Point', { hold: 1.5 }], [4.8, 'Encourage'],
        [6.2, 'LookAround'], [8.35, 'Charged'], [9.07, 'ZapWave', { speed: 1.3 }]
      ],
      talk: [[2.95, 4.74]],
      blinks: [6.05, 8.3],
      stand: [310, 586, 2.15]
    },
    /* The ending: his bolt and eyes come up out of the wave and look about, he jumps right out, floats there a while
       (a wave to us, a laugh, a cheer, a little dance, a wave goodbye), and sinks back. */
    ending: {
      round: 15, still: 5.05,
      moves: [
        [1.35, 'LookAround', { speed: 1.5 }], [2.85, 'JumpForJoy'], [4.7, 'StrollNotice'], [6.4, 'Giggle'], [7.4, 'Cheer'],
        [8.5, 'Dance', { loop: 3, fadeOut: 0.2 }], [11.8, 'Wave']
      ],
      blinks: [4.45, 6.25, 11.65],
      stand: function (t) {
        var y = through(t, [[0.8, 650], [1.4, 464], [2.6, 460], [2.86, 480]]);
        if (t > 2.86 && t <= 3.62) y = 480 + (394 - 480) * clamp01((t - 2.86) / 0.76) - 170 * arc(t, 2.86, 3.62);
        if (t > 3.62) y = through(t, [[3.62, 394], [3.8, 424], [4.15, 394], [13.2, 394], [14.1, 650]]);
        var afloat = ramp(t, 4.0, 4.6) * (1 - ramp(t, 13.0, 13.4));
        return [300, y + 5 * afloat * Math.sin(t * TAU / 2.5), 1.45, 3.2 * afloat * Math.sin(t * TAU / 3.75 + 1), 1, 1];
      }
    }
  };

  function part(sc, sel) { return sc.parts[sel] || (sc.parts[sel] = Array.prototype.slice.call(sc.el.querySelectorAll(sel))); }
  function setOpacity(sc, sel, v) { part(sc, sel).forEach(function (e) { e.style.opacity = v.toFixed(3); }); }

  var scenes = els.map(function (el) {
    var name = el.getAttribute('data-play'), dims = (el.getAttribute('data-stage') || '600x600').split('x');
    return { el: el, name: name, score: SCORES[name], canvas: el.querySelector('canvas'), stage: [parseFloat(dims[0]), parseFloat(dims[1])],
             fit: el.getAttribute('data-fit'), start: el.getAttribute('data-start') || 'view', parts: {},
             made: false, loaded: false, started: false, inView: false, clock: 0, breath: 0, held: null };
  }).filter(function (sc) { return sc.score && sc.canvas; });

  /* ---- the runtime and the file: fetched once, shared by every scene ---- */
  var rt = null, file = null, fileState = 'waiting', queue = [];   /* waiting | ready | failed */
  function whenFile(fn) { if (fileState === 'waiting') queue.push(fn); else fn(); }
  function settle(state) {
    if (fileState !== 'waiting') return;
    fileState = state;
    queue.splice(0).forEach(function (fn) { fn(); });
  }

  /* A scene that cannot play shows its still picture (and whatever it was going to replace). */
  function still(sc) {
    sc.loaded = false;
    sc.el.classList.remove('is-live');
    sc.el.classList.add('is-still');
    var hide = sc.el.getAttribute('data-hide'), target = hide && document.querySelector(hide);
    if (target) target.style.visibility = 'visible';
  }

  /* The timelines a score names, and the ones every pose starts from. */
  function namesOf(score) {
    var names = ['ViewFront', 'Rest', 'CostumeNone', 'Idle', 'Blink', 'TalkMouth'];
    (score.moves || []).forEach(function (m) { names.push(m[1]); });
    return names.filter(function (n, i) { return names.indexOf(n) === i; });
  }

  /* One artboard of the file for each scene, with the timelines its score plays, and a renderer on its canvas. */
  function make(sc) {
    whenFile(function () {
      if (fileState !== 'ready') { still(sc); return; }
      try {
        sc.ab = file.artboardByName('Ohmie');
        sc.by = {};
        namesOf(sc.score).forEach(function (n) {
          var a = sc.ab.animationByName(n);
          if (!a) throw new Error('no timeline ' + n);
          sc.by[n] = { inst: new rt.LinearAnimationInstance(a, sc.ab), len: a.duration / a.fps };
        });
        sc.canvas.getContext('2d');     /* the 2d context has to be there before the renderer is made */
        sc.r = rt.makeRenderer(sc.canvas);
        sc.loaded = true;
        fitScene(sc);
        if (sc.burst) sc.burst();
        sync(sc);
      } catch (e) { still(sc); }
    });
  }

  /* The canvas has the box's size in device pixels (two a point at most), and the stage is laid into it. */
  function fitScene(sc) {
    var w = sc.el.clientWidth, h = sc.el.clientHeight, dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (!w || !h) return;
    var k = sc.fit === 'height' ? h / sc.stage[1] : Math.min(w / sc.stage[0], h / sc.stage[1]);
    sc.canvas.width = Math.round(w * dpr); sc.canvas.height = Math.round(h * dpr);
    sc.k = k * dpr;
    sc.ox = (w - sc.stage[0] * k) / 2 * dpr; sc.oy = (h - sc.stage[1] * k) / 2 * dpr;
    sc.L = { x0: -sc.ox / sc.k, x1: (w * dpr - sc.ox) / sc.k };      /* the part of the stage that shows, in its own units */
    if (sc.loaded) { draw(sc, timeOf(sc)); rt.resolveAnimationFrame(); }
  }

  function timeOf(sc) { return sc.held === null ? sc.clock : sc.held; }

  function put(sc, name, time, mix) {
    var a = sc.by[name];
    a.inst.time = time < 0 ? 0 : time > a.len ? a.len : time;
    a.inst.apply(mix);
  }

  /* One frame of a scene at second t. His breathing runs on the scene's own clock and not on the round's, so a round
     of any length ends as it began. */
  function draw(sc, t) {
    var s = sc.score, by = sc.by, i, m;
    put(sc, 'ViewFront', 0, 1); put(sc, 'Rest', by.Rest.len, 1); put(sc, 'CostumeNone', by.CostumeNone.len, 1);
    put(sc, 'Idle', (sc.held === null ? sc.breath : t) % by.Idle.len, 1);
    var moves = s.moves || [];
    for (i = 0; i < moves.length; i++) {
      m = moves[i];
      var o = m[2] || {}, speed = o.speed || 1, from = o.from || 0, to = o.to || by[m[1]].len, len = to - from;
      var lt = (t - m[0]) * speed;
      if (lt < 0) continue;
      var mix = clamp01((t - m[0]) / (o.fadeIn || 0.05)), fade = o.fadeOut || 0.07, time, over;
      if (o.loop) { time = from + lt % len; over = t - m[0] - o.loop; }
      else { time = from + Math.min(lt, len); over = t - m[0] - len / speed - (o.hold || 0); }
      if (o.back) time = to - (time - from);
      if (over > 0) mix *= 1 - smooth(clamp01(over / fade));
      if (mix > 0) put(sc, m[1], time, mix);
    }
    var blinks = s.blinks || [];
    for (i = 0; i < blinks.length; i++) {
      var bt = t - blinks[i];
      if (bt >= 0 && bt <= by.Blink.len + 0.02) put(sc, 'Blink', bt, 1);
    }
    var talk = s.talk || [];
    for (i = 0; i < talk.length; i++) if (t >= talk[i][0] && t < talk[i][1]) { put(sc, 'TalkMouth', t % by.TalkMouth.len, 1); break; }
    sc.ab.advance(0);
    /* where he stands: his feet at (x, y) on the stage, sized, leaning and squashed about them */
    var p = typeof s.stand === 'function' ? s.stand(t, sc.L) : s.stand;
    var size = p[2] * sc.k, lean = (p[3] || 0) * Math.PI / 180, c = Math.cos(lean), n = Math.sin(lean);
    var sx = (p[4] || 1) * size, sy = (p[5] || 1) * size, fx = sc.ox + p[0] * sc.k, fy = sc.oy + p[1] * sc.k, r = sc.r;
    r.clear(); r.save();
    r.transform(c * sx, n * sx, -n * sy, c * sy, fx - (c * sx * FEET[0] - n * sy * FEET[1]), fy - (n * sx * FEET[0] + c * sy * FEET[1]));
    sc.ab.draw(r);
    r.restore(); r.flush();
    if (s.also) s.also(t, sc);
  }

  /* Play or pause a scene to match what the visitor can see. A scene shows from the moment it first plays. */
  function sync(sc) {
    if (!sc.loaded) return;
    sc.playing = sc.inView && !document.hidden && sc.started;
    if (sc.playing) { if (!sc.el.classList.contains('is-live')) { draw(sc, timeOf(sc)); rt.resolveAnimationFrame(); sc.el.classList.add('is-live'); } wake(); }
  }

  /* ---- the clock: one loop for every scene that is playing; a scene's clock moves only while it plays ---- */
  var ticking = false, last = 0;
  function wake() { if (!ticking) { ticking = true; last = 0; requestAnimationFrame(tick); } }
  function tick(now) {
    var dt = Math.min(0.1, (now - (last || now)) / 1000), busy = false;
    last = now;
    scenes.forEach(function (sc) {
      if (!sc.loaded || !sc.playing) return;
      busy = true;
      if (sc.held === null) {
        sc.clock += dt; sc.breath += dt;
        var intro = sc.score.intro || 0, round = sc.score.round;
        if (sc.clock >= intro + round) sc.clock -= round;
      }
      try { draw(sc, timeOf(sc)); } catch (e) { still(sc); }
    });
    if (busy) { rt.resolveAnimationFrame(); requestAnimationFrame(tick); } else ticking = false;
  }

  /* ---- watching ---- */
  scenes.forEach(function (sc) {
    /* made a little before it is needed */
    new IntersectionObserver(function (es) {
      if (es[es.length - 1].isIntersecting && !sc.made) { sc.made = true; make(sc); }
    }, { rootMargin: '400px 0px' }).observe(sc.el);
    new IntersectionObserver(function (es) {
      var e = es[es.length - 1];
      sc.inView = e.isIntersecting;
      if (e.intersectionRatio >= 0.34 && sc.start === 'view') sc.started = true;
      sync(sc);
    }, { threshold: [0, 0.34] }).observe(sc.el);
    if (sc.start === 'load') {
      /* the hero: about a second and a half into the page, or as soon after that as the scene is ready, the phone
         squashes and Ohmie comes out of it */
      sc.burst = function () {
        if (sc.bursting || !sc.due || !sc.loaded) return;
        sc.bursting = true;
        root.classList.add('rv-burst');
        setTimeout(function () { sc.started = true; sync(sc); }, 180);
      };
      setTimeout(function () { sc.due = true; sc.burst(); }, Math.max(0, 1500 - performance.now()));
    }
    /* Giving a canvas a new size empties it: the scene is drawn into its new size at once, before the browser paints,
       so a window dragged wider or narrower never shows a hole where a scene is. */
    if ('ResizeObserver' in window) new ResizeObserver(function () { if (sc.loaded) fitScene(sc); }).observe(sc.el);
  });
  document.addEventListener('visibilitychange', function () { scenes.forEach(sync); });

  /* For filming and for checks: ohmieScenes.at('band', 3.3) holds that scene at that second, at('band', null) lets
     it run again; list() names the scenes with their rounds once they are made. */
  window.ohmieScenes = {
    at: function (name, t) {
      scenes.forEach(function (sc) {
        if (sc.name !== name || !sc.loaded) return;
        sc.held = t === null || t === undefined ? null : t;
        sc.started = true;
        draw(sc, timeOf(sc)); rt.resolveAnimationFrame();
        sc.el.classList.add('is-live');
        sync(sc);
      });
    },
    list: function () {
      return scenes.map(function (sc) { return { name: sc.name, loaded: sc.loaded, intro: sc.score.intro || 0, round: sc.score.round, still: sc.score.still, stage: sc.stage }; });
    }
  };

  /* ---- loading: the runtime, then the file ---- */
  function fail() { settle('failed'); }
  function load() {
    if (typeof rive === 'undefined' || !rive.RuntimeLoader || !rive.RuntimeLoader.awaitInstance) { fail(); return; }
    try {
      rive.RuntimeLoader.setWasmUrl('assets/vendor/rive/rive.wasm');
      rive.RuntimeLoader.awaitInstance().then(function (runtime) {
        rt = runtime;
        return fetch(FILE);
      }).then(function (res) {
        if (!res.ok) throw new Error('file');
        return res.arrayBuffer();
      }).then(function (buf) {
        return rt.load(new Uint8Array(buf));
      }).then(function (f) {
        file = f;
        settle(file ? 'ready' : 'failed');
      }).catch(fail);
    } catch (e) { fail(); }
  }
  function inject() {
    var s = document.createElement('script');
    s.src = 'assets/vendor/rive/rive.js';
    s.async = true;
    s.addEventListener('load', load);
    s.addEventListener('error', fail);
    document.head.appendChild(s);
    setTimeout(fail, 15000);   /* neither loaded nor failed after 15 s: the stills take over (settle ignores a late answer) */
  }
  function schedule() {
    if ('requestIdleCallback' in window) window.requestIdleCallback(inject, { timeout: 2000 });
    else window.setTimeout(inject, 500);
  }
  if (document.readyState === 'complete') schedule();
  else window.addEventListener('load', schedule);
})();

/* ---------- 6. the Android wait list ----------
   For a visitor on an Android phone (html.android, set in the head) the band moves up to sit right under the first
   screen (under the subjects strip, where that shows), where the hero's button leads. The form sends the email, the
   first name if given, the early-version tick and the visit's campaign tag (the one block 0 stamps on the store
   links) to one function in Ohmie's Supabase project, join_android_waitlist, with the project's public key. That
   function can only add to the list: nothing can be read back through it, and it answers the same way whether the
   address was new or already there. PostHog gets a count of taps and of sign-ups, never the address or the name.
   The form's own onsubmit="return false" keeps a browser from ever sending it by itself, which would put the
   address in the page's URL. */
(function () {
  'use strict';
  var band = document.getElementById('android');
  var form = document.getElementById('androidForm');
  if (!band || !form) return;
  var JOIN = 'https://jhgafhzojobqbiubqhef.supabase.co/rest/v1/rpc/join_android_waitlist';
  var KEY = 'sb_publishable_bBIoQMmJAgk1JX54vbxvgg_fOTtuJQ0';   /* the project's public client key, the one the app ships; it cannot read the list */
  var ADDRESS = /^[a-z0-9][a-z0-9._%+'-]*@[a-z0-9][a-z0-9.-]*\.[a-z]{2,}$/i;   /* the test the database makes too */

  if (document.documentElement.classList.contains('android')) {
    var hero = document.querySelector('.hero');
    var strip = hero && hero.nextElementSibling;
    var above = strip && strip.classList.contains('strip') ? strip : hero;
    if (above && above.parentNode) above.parentNode.insertBefore(band, above.nextSibling);
  }

  function count(name, props) { if (window.posthog && typeof posthog.capture === 'function') posthog.capture(name, props); }
  document.addEventListener('click', function (e) {
    var link = e.target && e.target.closest ? e.target.closest('a[data-android]') : null;
    if (link) count('Site.androidWaitlistClicked', { placement: link.getAttribute('data-android') });
  });

  var email = document.getElementById('androidEmail'), first = document.getElementById('androidName');
  var test = document.getElementById('androidTest'), note = document.getElementById('androidNote');
  var done = document.getElementById('androidDone'), button = form.querySelector('button[type="submit"]');
  var tagged = document.querySelector('a[href*="&ct="]');
  var source = tagged ? (/[?&]ct=([A-Za-z0-9_-]+)/.exec(tagged.getAttribute('href')) || [])[1] : null;

  function say(text) { note.textContent = text; }
  function wrongAddress() {
    email.setAttribute('aria-invalid', 'true');
    say('Please check the email address.');
    email.focus();
  }
  email.addEventListener('input', function () { email.removeAttribute('aria-invalid'); say(''); });
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (button.disabled) return;
    var address = email.value.trim();
    if (address.length > 254 || !ADDRESS.test(address)) { wrongAddress(); return; }
    button.disabled = true;
    say('');
    fetch(JOIN, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'apikey': KEY, 'Authorization': 'Bearer ' + KEY },
      body: JSON.stringify({ p_email: address, p_first_name: first.value.trim() || null, p_wants_test: test.checked, p_source: source || 'ohmie_site' })
    }).then(function (res) {
      if (res.status === 400) { button.disabled = false; wrongAddress(); return; }   /* the database did not take the address */
      if (!res.ok) throw new Error(String(res.status));
      form.parentNode.classList.add('is-done');
      done.focus({ preventScroll: true });
      band.querySelector('.android-card').scrollIntoView({ block: 'nearest' });
      count('Site.androidWaitlistJoined');
    }).catch(function () {
      button.disabled = false;
      say("That didn't go through. Please try again in a minute.");
    });
  });
})();
