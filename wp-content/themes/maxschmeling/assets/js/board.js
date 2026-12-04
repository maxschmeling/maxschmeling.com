/**
 * Whiteboard homepage.
 *
 * Every stroke on the front page is generated here: hand-drawn boxes, arrows,
 * doodles and marker lettering. Scroll position decides how much of each stroke
 * is drawn, and on wide screens a camera follows the marker from one frame of
 * the board to the next before pulling back to show the whole board.
 *
 * Modes:
 * - "board": wide screens with motion allowed. Frames sit on one big whiteboard.
 * - "stack": small screens or reduced motion. Frames stack like a normal page and
 *   draw themselves as they scroll into view (instantly with reduced motion).
 * Without JavaScript the page is a plain, fully readable stacked layout.
 *
 * @package MaxSchmeling
 */
( () => {
	'use strict';

	const doc = document;
	const root = doc.documentElement;
	const wrap = doc.querySelector( '[data-board]' );

	if ( ! wrap ) {
		return;
	}

	// Tell the inline head script this file arrived and parsed. Without this marker it
	// falls back to the plain layout at DOMContentLoaded (see functions.php).
	root.classList.add( 'board-js', 'board-boot' );

	/** Fall back to the plain, fully drawn-out page. */
	const bail = () => {
		root.classList.remove( 'board-js', 'board-on', 'board-ready', 'board-overview', 'board-playing' );
		root.classList.add( 'board-stack' );
		wrap.querySelectorAll( '.board, .board-scroll, [data-pop]' ).forEach( ( el ) => el.removeAttribute( 'style' ) );
		wrap.querySelectorAll( '.frame' ).forEach( ( el ) => {
			el.style.left = '';
			el.style.top = '';
		} );
		wrap.querySelectorAll( '.gen, .board-gen' ).forEach( ( el ) => el.remove() );
		wrap.querySelectorAll( '.w' ).forEach( ( el ) => {
			el.classList.remove( 'w-off' );
			el.style.clipPath = '';
		} );
		wrap.querySelectorAll( '.is-lettered' ).forEach( ( el ) => {
			el.classList.remove( 'is-lettered' );
			if ( el.dataset.text ) {
				el.textContent = el.dataset.text;
			}
		} );
		doc.querySelectorAll( '.board-hud, .board-marker, .view-switch' ).forEach( ( el ) => el.remove() );
	};

	if (
		typeof SVGPathElement === 'undefined' ||
		! ( 'getTotalLength' in SVGPathElement.prototype ) ||
		! window.matchMedia
	) {
		bail();
		return;
	}

	const SVGNS = 'http://www.w3.org/2000/svg';
	const COLORS = {
		ink: '#25282c',
		blue: '#2a5db4',
		green: '#2c9454',
		red: '#d4542c',
		yellow: '#e2ad1b',
		purple: '#7a4fb0',
		gray: '#8b9096',
	};
	const STRINGS = Object.assign(
		{
			play: 'Play',
			pause: 'Pause',
			hint: 'Esc to stop',
			nav: 'Whiteboard chapters',
			whole: 'The whole picture',
			count: '%1$s / %2$s',
			page: 'Plain page',
			pageLabel: 'Read this as a plain page',
			board: 'Switch back to the whiteboard',
		},
		parseJSON( wrap.dataset.strings )
	);
	const reduceMQ = window.matchMedia( '(prefers-reduced-motion: reduce)' );

	/* "Plain page" preference, also read by the inline head script in functions.php. */
	const VIEW_KEY = 'maxschmeling-board-view';
	const prefersPage = () => {
		try {
			return window.localStorage.getItem( VIEW_KEY ) === 'page';
		} catch ( e ) {
			return false;
		}
	};
	const setPrefersPage = ( on ) => {
		try {
			if ( on ) {
				window.localStorage.setItem( VIEW_KEY, 'page' );
			} else {
				window.localStorage.removeItem( VIEW_KEY );
			}
		} catch ( e ) {}
	};

	/* Decorations drawn before an element's own content; the rest come after. */
	const PRE = new Set( [ 'box', 'hatch', 'hatch-round', 'ring', 'highlight', 'dot' ] );

	/* Board camera framing (screen px). */
	const TOP_SPACE = 84;
	const TOP_SPACE_SCROLLED = 36;
	const BOTTOM_SPACE = 100;
	const SIDE_SPACE = 40;
	/*
	 * Frames are fitted to their content. Board mode needs every frame to fit at a
	 * scale of at least ~0.55 (30px design text reads as ~16.5px), which works out to
	 * a 900x640 viewport for the tallest frame; smaller windows get the stacked page.
	 * Large screens keep the looser whole-frame fit, up to FIT_CAP.
	 */
	const BOARD_MIN_W = 900;
	const BOARD_MIN_H = 640;
	const FIT_CAP = 0.78;
	/* Timeline lengths, in "units" of roughly one screen of scrolling. */
	const TRAVEL = 1;
	const ZOOM = 1.3;
	const DIP = 0.3;
	/* The overview lettering finishes this far past the end of the zoom; autoplay stops just after. */
	const OVERVIEW_TAIL = 0.4;

	/* ------------------------------------------------------------------ *
	 * Small helpers
	 * ------------------------------------------------------------------ */

	function parseJSON( value ) {
		try {
			return value ? JSON.parse( value ) : {};
		} catch ( e ) {
			return {};
		}
	}

	const clamp = ( v, a = 0, b = 1 ) => Math.min( b, Math.max( a, v ) );
	const lerp = ( a, b, t ) => a + ( b - a ) * t;
	const easeInOut = ( t ) => ( t < 0.5 ? 4 * t * t * t : 1 - Math.pow( -2 * t + 2, 3 ) / 2 );
	const easeOutBack = ( t ) => {
		const c = 1.6;
		return 1 + ( c + 1 ) * Math.pow( t - 1, 3 ) + c * Math.pow( t - 1, 2 );
	};
	const f = ( n ) => Math.round( n * 10 ) / 10;
	const f3 = ( n ) => Math.round( n * 1000 ) / 1000;
	const now = () => performance.now();

	function hashStr( s ) {
		let h = 2166136261 >>> 0;
		for ( let i = 0; i < s.length; i++ ) {
			h ^= s.charCodeAt( i );
			h = Math.imul( h, 16777619 );
		}
		return h >>> 0;
	}

	/** Seeded PRNG (mulberry32) so every stroke looks the same on every visit. */
	function makeRng( seed ) {
		let a = seed >>> 0 || 1;
		return () => {
			a = ( a + 0x6d2b79f5 ) | 0;
			let t = Math.imul( a ^ ( a >>> 15 ), 1 | a );
			t = ( t + Math.imul( t ^ ( t >>> 7 ), 61 | t ) ) ^ t;
			return ( ( t ^ ( t >>> 14 ) ) >>> 0 ) / 4294967296;
		};
	}

	const jit = ( r, amt ) => ( r() * 2 - 1 ) * amt;

	function svgEl( tag, attrs, parent ) {
		const el = doc.createElementNS( SVGNS, tag );
		for ( const k in attrs ) {
			el.setAttribute( k, attrs[ k ] );
		}
		if ( parent ) {
			parent.appendChild( el );
		}
		return el;
	}

	function format( str, ...args ) {
		return str.replace( /%(\d)\$s/g, ( m, n ) => String( args[ n - 1 ] ?? '' ) );
	}

	/* ------------------------------------------------------------------ *
	 * Hand-drawn path generators. All return SVG path data.
	 * ------------------------------------------------------------------ */

	/** Smooth curve through points (Catmull-Rom as cubic Béziers). */
	function dSmooth( pts ) {
		if ( pts.length < 2 ) {
			return '';
		}
		let d = `M${ f( pts[ 0 ][ 0 ] ) } ${ f( pts[ 0 ][ 1 ] ) }`;
		for ( let i = 0; i < pts.length - 1; i++ ) {
			const p0 = pts[ i - 1 ] || pts[ i ];
			const p1 = pts[ i ];
			const p2 = pts[ i + 1 ];
			const p3 = pts[ i + 2 ] || p2;
			const c1x = p1[ 0 ] + ( p2[ 0 ] - p0[ 0 ] ) / 6;
			const c1y = p1[ 1 ] + ( p2[ 1 ] - p0[ 1 ] ) / 6;
			const c2x = p2[ 0 ] - ( p3[ 0 ] - p1[ 0 ] ) / 6;
			const c2y = p2[ 1 ] - ( p3[ 1 ] - p1[ 1 ] ) / 6;
			d += `C${ f( c1x ) } ${ f( c1y ) } ${ f( c2x ) } ${ f( c2y ) } ${ f( p2[ 0 ] ) } ${ f( p2[ 1 ] ) }`;
		}
		return d;
	}

	function catmull( p0, p1, p2, p3, t ) {
		const t2 = t * t;
		const t3 = t2 * t;
		return [ 0, 1 ].map(
			( k ) =>
				0.5 *
				( 2 * p1[ k ] +
					( -p0[ k ] + p2[ k ] ) * t +
					( 2 * p0[ k ] - 5 * p1[ k ] + 4 * p2[ k ] - p3[ k ] ) * t2 +
					( -p0[ k ] + 3 * p1[ k ] - 3 * p2[ k ] + p3[ k ] ) * t3 )
		);
	}

	function sampleSmooth( pts, per = 10 ) {
		const out = [];
		for ( let i = 0; i < pts.length - 1; i++ ) {
			const p0 = pts[ i - 1 ] || pts[ i ];
			const p3 = pts[ i + 2 ] || pts[ i + 1 ];
			for ( let s = 0; s < per; s++ ) {
				out.push( catmull( p0, pts[ i ], pts[ i + 1 ], p3, s / per ) );
			}
		}
		out.push( pts[ pts.length - 1 ] );
		return out;
	}

	/** A slightly bowed line with a little overshoot at each end. */
	function dLine( r, x1, y1, x2, y2, o = {} ) {
		const dx = x2 - x1;
		const dy = y2 - y1;
		const len = Math.hypot( dx, dy ) || 1;
		const ux = dx / len;
		const uy = dy / len;
		const j = o.jitter ?? Math.min( 2.2, len * 0.02 );
		const over = o.over ?? Math.min( 5, len * 0.03 );
		const ax = x1 - ux * over * r() + jit( r, j );
		const ay = y1 - uy * over * r() + jit( r, j );
		const bx = x2 + ux * over * r() + jit( r, j );
		const by = y2 + uy * over * r() + jit( r, j );
		const bow = jit( r, ( o.bow ?? 1 ) * Math.min( 9, len * 0.025 ) );
		const cx = ( ax + bx ) / 2 - uy * bow;
		const cy = ( ay + by ) / 2 + ux * bow;
		return `M${ f( ax ) } ${ f( ay ) }Q${ f( cx ) } ${ f( cy ) } ${ f( bx ) } ${ f( by ) }`;
	}

	/** A connected run of bowed segments. `close` overshoots past the start like a real box. */
	function dPoly( r, pts, o = {} ) {
		const j = o.jitter ?? 2;
		const P = pts.map( ( [ x, y ] ) => [ x + jit( r, j ), y + jit( r, j ) ] );
		if ( o.close ) {
			const [ x0, y0 ] = P[ 0 ];
			const [ x1, y1 ] = P[ 1 ];
			const t = 0.06 + r() * 0.08;
			P.push( [ x0 + jit( r, j * 1.6 ), y0 + jit( r, j * 1.6 ) ] );
			P.push( [ x0 + ( x1 - x0 ) * t + jit( r, j ), y0 + ( y1 - y0 ) * t + jit( r, j ) ] );
		}
		let d = `M${ f( P[ 0 ][ 0 ] ) } ${ f( P[ 0 ][ 1 ] ) }`;
		for ( let i = 1; i < P.length; i++ ) {
			const [ ax, ay ] = P[ i - 1 ];
			const [ bx, by ] = P[ i ];
			const len = Math.hypot( bx - ax, by - ay ) || 1;
			const bow = jit( r, ( o.bow ?? 1 ) * Math.min( 7, len * 0.02 ) );
			const cx = ( ax + bx ) / 2 - ( ( by - ay ) / len ) * bow;
			const cy = ( ay + by ) / 2 + ( ( bx - ax ) / len ) * bow;
			d += `Q${ f( cx ) } ${ f( cy ) } ${ f( bx ) } ${ f( by ) }`;
		}
		return d;
	}

	function dCurve( r, pts, o = {} ) {
		const j = o.jitter ?? 2;
		return dSmooth( pts.map( ( [ x, y ] ) => [ x + jit( r, j ), y + jit( r, j ) ] ) );
	}

	/** A loose loop that doesn't quite close, the way people actually circle things. */
	function dEllipse( r, cx, cy, rx, ry, o = {} ) {
		const start = o.start ?? -Math.PI * ( 0.55 + r() * 0.3 );
		const turns = o.turns ?? 1.05 + r() * 0.08;
		const sweep = Math.PI * 2 * turns;
		const n = Math.max( 14, Math.round( ( ( rx + ry ) * turns ) / 7 ) );
		const wob = o.wobble ?? 0.03;
		const spiral = o.spiral ?? 0.06;
		const ph = r() * 6.28;
		const pts = [];
		for ( let i = 0; i <= n; i++ ) {
			const t = i / n;
			const a = start + sweep * t;
			const k = 1 + Math.sin( a * 2 + ph ) * wob + ( t - 0.5 ) * spiral;
			pts.push( [ cx + Math.cos( a ) * rx * k, cy + Math.sin( a ) * ry * k ] );
		}
		return dSmooth( pts );
	}

	/** Arrow shaft through points plus a separate head stroke. */
	function dArrow( r, pts, o = {} ) {
		const j = o.jitter ?? 2;
		let P = pts.map( ( [ x, y ] ) => [ x + jit( r, j ), y + jit( r, j ) ] );
		if ( P.length === 2 ) {
			const [ a, b ] = P;
			const len = Math.hypot( b[ 0 ] - a[ 0 ], b[ 1 ] - a[ 1 ] ) || 1;
			const bow = jit( r, len * 0.04 );
			P = [
				a,
				[
					( a[ 0 ] + b[ 0 ] ) / 2 - ( ( b[ 1 ] - a[ 1 ] ) / len ) * bow,
					( a[ 1 ] + b[ 1 ] ) / 2 + ( ( b[ 0 ] - a[ 0 ] ) / len ) * bow,
				],
				b,
			];
		}
		const shaft = dSmooth( P );
		const [ ex, ey ] = P[ P.length - 1 ];
		const [ px, py ] = P[ P.length - 2 ];
		const ang = Math.atan2( ey - py, ex - px );
		const h = o.head ?? 16;
		const spread = ( ( o.spread ?? 27 ) * Math.PI ) / 180;
		const a1 = ang + Math.PI - spread + jit( r, 0.09 );
		const a2 = ang + Math.PI + spread + jit( r, 0.09 );
		const h2 = h * ( 0.88 + r() * 0.2 );
		const head =
			`M${ f( ex + Math.cos( a1 ) * h ) } ${ f( ey + Math.sin( a1 ) * h ) }` +
			`L${ f( ex ) } ${ f( ey ) }` +
			`L${ f( ex + Math.cos( a2 ) * h2 ) } ${ f( ey + Math.sin( a2 ) * h2 ) }`;
		return { shaft, head, points: P };
	}

	function dStar( r, cx, cy, s ) {
		const k = s * 0.16;
		const p = [
			[ cx + jit( r, 1 ), cy - s ],
			[ cx + s, cy + jit( r, 1 ) ],
			[ cx + jit( r, 1 ), cy + s ],
			[ cx - s, cy + jit( r, 1 ) ],
		];
		return (
			`M${ f( p[ 0 ][ 0 ] ) } ${ f( p[ 0 ][ 1 ] ) }` +
			`Q${ f( cx + k ) } ${ f( cy - k ) } ${ f( p[ 1 ][ 0 ] ) } ${ f( p[ 1 ][ 1 ] ) }` +
			`Q${ f( cx + k ) } ${ f( cy + k ) } ${ f( p[ 2 ][ 0 ] ) } ${ f( p[ 2 ][ 1 ] ) }` +
			`Q${ f( cx - k ) } ${ f( cy + k ) } ${ f( p[ 3 ][ 0 ] ) } ${ f( p[ 3 ][ 1 ] ) }` +
			`Q${ f( cx - k ) } ${ f( cy - k ) } ${ f( p[ 0 ][ 0 ] ) } ${ f( p[ 0 ][ 1 ] + 2 ) }`
		);
	}

	function inside( shape, x, y ) {
		if ( shape.type === 'ellipse' ) {
			const dx = ( x - shape.cx ) / shape.rx;
			const dy = ( y - shape.cy ) / shape.ry;
			return dx * dx + dy * dy <= 1;
		}
		return x >= shape.x && x <= shape.x + shape.w && y >= shape.y && y <= shape.y + shape.h;
	}

	function shapeBounds( shape ) {
		if ( shape.type === 'ellipse' ) {
			return { x: shape.cx - shape.rx, y: shape.cy - shape.ry, w: shape.rx * 2, h: shape.ry * 2 };
		}
		return shape;
	}

	/** Back-and-forth marker scribble that colours in a shape. */
	function dHatch( r, shape, o = {} ) {
		const b = shapeBounds( shape );
		const gap = o.gap ?? 12;
		const a = ( ( o.angle ?? -36 ) * Math.PI ) / 180;
		const ca = Math.cos( a );
		const sa = Math.sin( a );
		const cx = b.x + b.w / 2;
		const cy = b.y + b.h / 2;
		const R = Math.hypot( b.w, b.h ) / 2 + 2;
		const step = Math.max( 2, gap / 3 );
		const pts = [];
		let flip = false;
		for ( let v = -R + gap / 2; v <= R; v += gap ) {
			let lo = Infinity;
			let hi = -Infinity;
			for ( let u = -R; u <= R; u += step ) {
				if ( inside( shape, cx + u * ca - v * sa, cy + u * sa + v * ca ) ) {
					lo = Math.min( lo, u );
					hi = Math.max( hi, u );
				}
			}
			if ( hi - lo < gap * 0.6 ) {
				continue;
			}
			lo += gap * 0.2 + jit( r, gap * 0.25 );
			hi -= gap * 0.2 + jit( r, gap * 0.25 );
			for ( const u of flip ? [ hi, lo ] : [ lo, hi ] ) {
				pts.push( [ cx + u * ca - v * sa + jit( r, 1.2 ), cy + u * sa + v * ca + jit( r, 1.2 ) ] );
			}
			flip = ! flip;
		}
		if ( pts.length < 2 ) {
			return '';
		}
		return pts.map( ( p, i ) => `${ i ? 'L' : 'M' }${ f( p[ 0 ] ) } ${ f( p[ 1 ] ) }` ).join( '' );
	}

	/* ------------------------------------------------------------------ *
	 * Single-stroke marker alphabet. Cap height 100, baseline at y = 100.
	 * [advance width, [strokes in drawing order]]
	 * ------------------------------------------------------------------ */

	const GLYPHS = {
		A: [ 72, [ 'M2 100L36 0L70 100', 'M15 64H57' ] ],
		B: [ 62, [ 'M6 100V0', 'M6 0H32C62 0 62 48 32 48H6', 'M32 48C68 48 68 100 32 100H6' ] ],
		C: [ 62, [ 'M62 18C55 6 44 0 33 0C12 0 2 24 2 50C2 78 13 100 34 100C47 100 57 92 62 80' ] ],
		D: [ 64, [ 'M6 100V0', 'M6 0H26C52 0 62 24 62 50C62 78 50 100 26 100H6' ] ],
		E: [ 54, [ 'M6 0V100', 'M6 0H52', 'M6 50H44', 'M6 100H54' ] ],
		F: [ 52, [ 'M6 0V100', 'M6 0H52', 'M6 50H44' ] ],
		G: [ 68, [ 'M62 16C55 5 45 0 34 0C12 0 2 24 2 50C2 78 13 100 35 100C54 100 65 88 65 66V58H40' ] ],
		H: [ 64, [ 'M6 0V100', 'M58 0V100', 'M6 50H58' ] ],
		I: [ 26, [ 'M13 0V100', 'M1 0H25', 'M1 100H25' ] ],
		J: [ 50, [ 'M46 0V70C46 90 36 100 23 100C11 100 3 92 1 80' ] ],
		K: [ 60, [ 'M6 0V100', 'M56 0L6 62', 'M24 42L58 100' ] ],
		L: [ 50, [ 'M6 0V100H50' ] ],
		M: [ 80, [ 'M4 100L8 0L40 66L72 0L76 100' ] ],
		N: [ 64, [ 'M6 100V0L58 100V0' ] ],
		O: [ 72, [ 'M36 0C13 0 2 24 2 50C2 77 13 100 36 100C59 100 70 77 70 50C70 24 59 0 36 0' ] ],
		P: [ 58, [ 'M6 100V0', 'M6 0H31C61 0 61 54 31 54H6' ] ],
		Q: [ 72, [ 'M36 0C13 0 2 24 2 50C2 77 13 100 36 100C59 100 70 77 70 50C70 24 59 0 36 0', 'M46 74L72 104' ] ],
		R: [ 60, [ 'M6 100V0', 'M6 0H31C61 0 61 52 31 52H6', 'M30 52L58 100' ] ],
		S: [ 58, [ 'M55 16C49 5 39 0 29 0C13 0 3 10 3 24C3 40 17 46 29 50C43 54 57 60 57 76C57 92 45 100 29 100C15 100 5 94 1 82' ] ],
		T: [ 64, [ 'M2 0H62', 'M32 0V100' ] ],
		U: [ 64, [ 'M6 0V64C6 88 18 100 32 100C47 100 58 88 58 64V0' ] ],
		V: [ 68, [ 'M2 0L34 100L66 0' ] ],
		W: [ 94, [ 'M2 0L22 100L47 26L72 100L92 0' ] ],
		X: [ 62, [ 'M4 0L58 100', 'M58 0L4 100' ] ],
		Y: [ 64, [ 'M2 0L32 50L62 0', 'M32 50V100' ] ],
		Z: [ 60, [ 'M4 0H56L4 100H58' ] ],
		0: [ 58, [ 'M29 0C10 0 2 25 2 50C2 76 10 100 29 100C48 100 56 76 56 50C56 25 48 0 29 0' ] ],
		1: [ 38, [ 'M8 20L24 0V100' ] ],
		2: [ 58, [ 'M3 22C7 8 17 0 29 0C45 0 55 10 55 26C55 46 31 62 3 100H57' ] ],
		3: [ 56, [ 'M4 10C11 3 19 0 28 0C44 0 52 10 52 24C52 40 40 48 25 48C45 48 56 58 56 74C56 92 42 100 27 100C15 100 6 95 1 87' ] ],
		4: [ 60, [ 'M44 100V0L2 70H60' ] ],
		5: [ 56, [ 'M52 0H12L8 44C15 40 23 38 30 38C46 38 56 52 56 68C56 88 44 100 27 100C15 100 6 94 1 86' ] ],
		6: [ 58, [ 'M50 8C44 3 37 0 30 0C11 0 3 26 3 56C3 84 13 100 30 100C46 100 56 88 56 70C56 52 46 42 30 42C18 42 8 50 3 60' ] ],
		7: [ 56, [ 'M2 0H56L18 100' ] ],
		8: [ 58, [ 'M29 48C13 48 5 38 5 24C5 10 15 0 29 0C43 0 53 10 53 24C53 38 45 48 29 48C11 48 2 60 2 74C2 90 13 100 29 100C45 100 56 90 56 74C56 60 47 48 29 48' ] ],
		9: [ 58, [ 'M55 40C51 50 41 56 29 56C13 56 3 46 3 28C3 12 15 0 29 0C47 0 55 16 55 40C55 74 47 100 25 100C15 100 9 96 5 92' ] ],
		'.': [ 18, [ 'M9 97L9.4 97.4' ] ],
		',': [ 18, [ 'M11 92L5 112' ] ],
		"'": [ 16, [ 'M8 2L6 26' ] ],
		'!': [ 20, [ 'M10 0V66', 'M10 96L10.4 96.4' ] ],
		'?': [ 52, [ 'M3 20C5 8 15 0 27 0C41 0 51 10 51 24C51 40 27 46 27 66', 'M27 96L27.4 96.4' ] ],
		'-': [ 42, [ 'M4 56H38' ] ],
		'&': [ 68, [ 'M64 100L16 34C8 22 12 0 30 0C43 0 49 10 49 20C49 36 29 44 19 52C7 60 1 68 1 80C1 94 13 100 27 100C41 100 55 90 65 62' ] ],
		':': [ 18, [ 'M9 36L9.4 36.4', 'M9 92L9.4 92.4' ] ],
		'/': [ 46, [ 'M44 0L2 100' ] ],
		'+': [ 52, [ 'M26 26V82', 'M2 54H50' ] ],
		'(': [ 30, [ 'M26 -4C8 18 4 38 4 50C4 62 8 82 26 104' ] ],
		')': [ 30, [ 'M4 -4C22 18 26 38 26 50C26 62 22 82 4 104' ] ],
		'→': [ 84, [ 'M2 54H78', 'M56 32L80 54L56 76' ] ],
		'↑': [ 60, [ 'M30 100V6', 'M8 28L30 4L52 28' ] ],
		'↓': [ 60, [ 'M30 0V94', 'M8 72L30 96L52 72' ] ],
	};
	const LETTER_GAP = 14;
	const SPACE = 34;

	function normText( s ) {
		return s
			.toUpperCase()
			.replace( /[’‘`]/g, "'" )
			.replace( /[—–]/g, '-' )
			.replace( /\s+/g, ' ' )
			.trim();
	}

	function canLetter( s ) {
		for ( const ch of normText( s ) ) {
			if ( ch !== ' ' && ! GLYPHS[ ch ] ) {
				return false;
			}
		}
		return true;
	}

	function textUnits( s ) {
		let w = 0;
		for ( const ch of normText( s ) ) {
			w += ( ch === ' ' ? SPACE : GLYPHS[ ch ] ? GLYPHS[ ch ][ 0 ] : 0 ) + LETTER_GAP;
		}
		return Math.max( 0, w - LETTER_GAP );
	}

	function wrapWords( text, avail ) {
		const lines = [];
		let cur = '';
		for ( const word of normText( text ).split( ' ' ) ) {
			const test = cur ? `${ cur } ${ word }` : word;
			if ( ! cur || textUnits( test ) <= avail ) {
				cur = test;
			} else {
				lines.push( cur );
				cur = word;
			}
		}
		if ( cur ) {
			lines.push( cur );
		}
		return lines;
	}

	/** Letter `str` with marker strokes. `w` is the visual stroke width in parent units. */
	function drawLetters( pen, str, x, y, cap, o = {} ) {
		const s = cap / 100;
		const w = o.w ?? cap * 0.11;
		let cx = x;
		for ( const ch of normText( str ) ) {
			if ( ch === ' ' ) {
				cx += ( SPACE + LETTER_GAP ) * s;
				continue;
			}
			const g = GLYPHS[ ch ];
			if ( ! g ) {
				continue;
			}
			const sc = 1 + jit( pen.r, 0.04 );
			const rot = jit( pen.r, o.tilt ?? 3 );
			const dy = jit( pen.r, 3 ) * s;
			const grp = svgEl(
				'g',
				{
					transform: `translate(${ f( cx ) } ${ f( y + dy ) }) scale(${ f3( s * sc ) }) rotate(${ f( rot ) } ${ g[ 0 ] / 2 } 50)`,
				},
				pen.g
			);
			for ( const d of g[ 1 ] ) {
				pen.stroke( d, { ...o, w: w / ( s * sc ), into: grp, speed: o.speed ?? 1.8 } );
			}
			cx += ( g[ 0 ] + LETTER_GAP ) * s;
		}
		return cx - x;
	}

	/* ------------------------------------------------------------------ *
	 * Pen: collects strokes for one SVG surface, in drawing order.
	 * ------------------------------------------------------------------ */

	class Pen {
		constructor( g, seed, defaults = {} ) {
			this.g = g;
			this.r = makeRng( seed );
			this.c = defaults.c || 'ink';
			this.w = defaults.w || 5;
			this.speed = defaults.speed || 1;
			this.strokes = [];
		}

		stroke( d, o = {} ) {
			if ( ! d ) {
				return null;
			}
			const c = o.c || this.c;
			const path = svgEl( 'path', { d, class: `ink ink-${ c }${ o.hatch ? ' ink-hatch' : '' }${ o.cls ? ` ${ o.cls }` : '' }` }, o.into || this.g );
			path.style.strokeWidth = o.w ?? this.w;
			if ( o.opacity != null ) {
				path.style.opacity = o.opacity;
			}
			this.strokes.push( { path, color: c, speed: o.speed ?? this.speed, min: o.min } );
			return path;
		}

		line( x1, y1, x2, y2, o = {} ) {
			return this.stroke( dLine( this.r, x1, y1, x2, y2, o ), o );
		}

		poly( pts, o = {} ) {
			return this.stroke( dPoly( this.r, pts, o ), o );
		}

		rect( x, y, w, h, o = {} ) {
			return this.poly( [ [ x, y ], [ x + w, y ], [ x + w, y + h ], [ x, y + h ] ], { close: true, ...o } );
		}

		ellipse( cx, cy, rx, ry, o = {} ) {
			return this.stroke( dEllipse( this.r, cx, cy, rx, ry, o ), o );
		}

		curve( pts, o = {} ) {
			return this.stroke( dCurve( this.r, pts, o ), o );
		}

		arrow( pts, o = {} ) {
			const a = dArrow( this.r, pts, o );
			const shaft = this.stroke( a.shaft, o );
			this.stroke( a.head, { ...o, speed: ( o.speed ?? this.speed ) * 2, min: 0.06 } );
			return shaft;
		}

		dot( x, y, o = {} ) {
			return this.stroke( `M${ f( x ) } ${ f( y ) }l.4 .4`, { min: 0.05, ...o } );
		}

		star( cx, cy, s, o = {} ) {
			return this.stroke( dStar( this.r, cx, cy, s ), o );
		}

		hatch( shape, o = {} ) {
			const gap = o.gap ?? 12;
			return this.stroke( dHatch( this.r, shape, o ), {
				w: gap * 0.95,
				opacity: 0.3,
				speed: 2.4,
				...o,
				hatch: true,
			} );
		}

		dashes( pts, o = {} ) {
			const sm = sampleSmooth( pts, 12 );
			const dash = o.dash ?? 14;
			const gap = o.gap ?? 10;
			let acc = 0;
			let on = true;
			let seg = [ sm[ 0 ] ];
			for ( let i = 1; i < sm.length; i++ ) {
				acc += Math.hypot( sm[ i ][ 0 ] - sm[ i - 1 ][ 0 ], sm[ i ][ 1 ] - sm[ i - 1 ][ 1 ] );
				if ( on ) {
					seg.push( sm[ i ] );
				}
				if ( acc >= ( on ? dash : gap ) ) {
					if ( on && seg.length > 1 ) {
						this.stroke( dSmooth( seg ), { ...o, min: 0.04, speed: 2 } );
					}
					on = ! on;
					acc = 0;
					seg = [ sm[ i ] ];
				}
			}
		}

		text( str, x, y, cap, o = {} ) {
			return drawLetters( this, str, x, y, cap, o );
		}

		textCenter( str, cx, y, cap, o = {} ) {
			return drawLetters( this, str, cx - ( textUnits( str ) * cap ) / 200, y, cap, o );
		}
	}

	/* ------------------------------------------------------------------ *
	 * Timeline items. Each has a weight (share of its frame's drawing time),
	 * set(p) for 0..1, and tip(p) giving the marker position in client px.
	 * ------------------------------------------------------------------ */

	function strokeItem( s, k ) {
		const path = s.path;
		const len = path.getTotalLength() || 0.5;
		const m = path.getScreenCTM();
		const ppu = m ? Math.hypot( m.a, m.b ) / ( k || 1 ) : 1;
		const weight = Math.max( s.min ?? 0.07, ( len * ppu ) / 700 ) / ( s.speed || 1 );
		path.style.strokeDasharray = `${ f( len + 1 ) } ${ f( len + 40 ) }`;
		let last = -1;
		const item = {
			weight,
			color: s.color,
			set( p ) {
				if ( p === last ) {
					return;
				}
				last = p;
				if ( p <= 0 ) {
					path.style.visibility = 'hidden';
					return;
				}
				path.style.visibility = '';
				path.style.strokeDashoffset = f( ( len + 1 ) * ( 1 - p ) );
			},
			tip( p ) {
				const mm = path.getScreenCTM();
				if ( ! mm ) {
					return null;
				}
				const pt = path.getPointAtLength( len * p );
				return { x: mm.a * pt.x + mm.c * pt.y + mm.e, y: mm.b * pt.x + mm.d * pt.y + mm.f };
			},
		};
		item.set( 0 );
		return item;
	}

	function splitWords( el ) {
		if ( ! el.dataset.split ) {
			el.dataset.split = '1';
			const walker = doc.createTreeWalker( el, NodeFilter.SHOW_TEXT );
			const nodes = [];
			while ( walker.nextNode() ) {
				nodes.push( walker.currentNode );
			}
			for ( const node of nodes ) {
				if ( ! node.textContent.trim() || node.parentElement.closest( '.screen-reader-text, svg' ) ) {
					continue;
				}
				const frag = doc.createDocumentFragment();
				for ( const part of node.textContent.split( /(\s+)/ ) ) {
					if ( ! part ) {
						continue;
					}
					if ( /^\s+$/.test( part ) ) {
						frag.appendChild( doc.createTextNode( part ) );
					} else {
						const span = doc.createElement( 'span' );
						span.className = 'w';
						span.textContent = part;
						frag.appendChild( span );
					}
				}
				node.replaceWith( frag );
			}
		}
		return [ ...el.querySelectorAll( '.w' ) ];
	}

	function wordsItem( el, color ) {
		const words = splitWords( el );
		const n = words.length;
		if ( ! n ) {
			return null;
		}
		const state = new Array( n ).fill( -1 );
		let last = -1;
		const show = ( i, v ) => {
			if ( state[ i ] === v ) {
				return;
			}
			state[ i ] = v;
			const w = words[ i ];
			if ( v >= 1 ) {
				w.classList.remove( 'w-off' );
				w.style.clipPath = '';
			} else if ( v <= 0 ) {
				w.classList.add( 'w-off' );
				w.style.clipPath = '';
			} else {
				w.classList.remove( 'w-off' );
				w.style.clipPath = `inset(-30% ${ f( ( 1 - v ) * 100 ) }% -30% -12%)`;
			}
		};
		const item = {
			weight: clamp( n * 0.075, 0.18, 2 ) / ( el.dataset.speed ? +el.dataset.speed : 1 ),
			color,
			set( p ) {
				if ( p === last ) {
					return;
				}
				last = p;
				const pos = p * n;
				for ( let i = 0; i < n; i++ ) {
					show( i, clamp( pos - i ) );
				}
			},
			tip( p ) {
				const pos = p * n;
				const i = Math.min( n - 1, Math.floor( pos ) );
				const rc = words[ i ].getBoundingClientRect();
				if ( ! rc.width && ! rc.height ) {
					return null;
				}
				return { x: rc.left + rc.width * ( pos - i ), y: rc.top + rc.height * 0.8 };
			},
		};
		item.set( 0 );
		return item;
	}

	function popItem( el ) {
		let last = -1;
		const item = {
			weight: 0.35,
			color: null,
			set( p ) {
				if ( p === last ) {
					return;
				}
				last = p;
				if ( p <= 0 ) {
					el.style.opacity = '0';
					el.style.transform = '';
				} else if ( p >= 1 ) {
					el.style.opacity = '';
					el.style.transform = '';
				} else {
					const e = easeOutBack( p );
					el.style.opacity = String( clamp( p * 3 ) );
					el.style.transform = `translateY(${ f( ( 1 - e ) * 26 ) }px) scale(${ f3( 0.9 + 0.1 * e ) }) rotate(var(--rot, 0deg))`;
				}
			},
			tip: null,
		};
		item.set( 0 );
		return item;
	}

	class Timeline {
		constructor( items ) {
			this.items = items.filter( Boolean );
			let acc = 0;
			for ( const it of this.items ) {
				it.start = acc;
				acc += it.weight;
			}
			this.total = acc;
			this.p = -1;
			this.active = null;
			this.activeP = 0;
		}

		set( p ) {
			p = clamp( p );
			if ( p === this.p ) {
				return;
			}
			this.p = p;
			const T = p * this.total;
			this.active = null;
			for ( const it of this.items ) {
				let lp = p >= 1 ? 1 : clamp( ( T - it.start ) / it.weight );
				if ( lp > 0.9995 ) {
					lp = 1;
				}
				it.set( lp );
				if ( ! this.active && lp > 0 && lp < 1 && it.tip ) {
					this.active = it;
					this.activeP = lp;
				}
			}
		}

		tip() {
			if ( ! this.active ) {
				return null;
			}
			const pt = this.active.tip( this.activeP );
			return pt ? { pt, color: this.active.color || 'ink' } : null;
		}
	}

	const itemsOf = ( pen, k ) => ( pen ? pen.strokes.map( ( s ) => strokeItem( s, k ) ) : [] );

	/* ------------------------------------------------------------------ *
	 * Doodles. Each draws into a fixed viewBox; colours default to the
	 * element's data-ink.
	 * ------------------------------------------------------------------ */

	function cube( p, cx, cy, s, c, w = 4 ) {
		const h = s * 0.866;
		const top = [ cx, cy - s ];
		const ur = [ cx + h, cy - s / 2 ];
		const lr = [ cx + h, cy + s / 2 ];
		const bot = [ cx, cy + s ];
		const ll = [ cx - h, cy + s / 2 ];
		const ul = [ cx - h, cy - s / 2 ];
		p.poly( [ top, ur, lr, bot, ll, ul ], { close: true, c, w, jitter: 1.2 } );
		p.poly( [ ul, [ cx, cy ], ur ], { c, w, jitter: 1 } );
		p.line( cx, cy, cx, cy + s, { c, w, jitter: 1 } );
	}

	/** Rotate + translate a list of points. */
	function xf( pts, deg, tx, ty ) {
		const a = ( deg * Math.PI ) / 180;
		const c = Math.cos( a );
		const s = Math.sin( a );
		return pts.map( ( [ x, y ] ) => [ tx + x * c - y * s, ty + x * s + y * c ] );
	}

	function heartPts( cx, cy, s ) {
		return [
			[ 0, 42 ], [ -26, 22 ], [ -42, -2 ], [ -40, -24 ], [ -24, -36 ], [ -8, -32 ], [ 0, -18 ],
			[ 8, -32 ], [ 24, -36 ], [ 40, -24 ], [ 42, -2 ], [ 26, 22 ], [ 0, 42 ],
		].map( ( [ x, y ] ) => [ cx + x * s, cy + y * s ] );
	}

	function die( p, cx, cy, s, deg, pips, c ) {
		const h = s / 2;
		p.poly( xf( [ [ -h, -h ], [ h, -h ], [ h, h ], [ -h, h ] ], deg, cx, cy ), { close: true, c, w: 4 } );
		const q = s * 0.26;
		const spots = {
			3: [ [ -q, -q ], [ 0, 0 ], [ q, q ] ],
			5: [ [ -q, -q ], [ q, -q ], [ 0, 0 ], [ -q, q ], [ q, q ] ],
		}[ pips ];
		for ( const [ x, y ] of xf( spots, deg, cx, cy ) ) {
			p.dot( x, y, { c, w: 8 } );
		}
	}

	const DOODLES = {
		laptop: {
			size: [ 560, 460 ],
			w: 6,
			draw( p ) {
				p.hatch( { type: 'ellipse', cx: 285, cy: 238, rx: 200, ry: 190 }, { c: 'green', gap: 18, opacity: 0.2, angle: -32 } );
				p.ellipse( 285, 238, 214, 204, { c: 'green', w: 4, turns: 0.78, start: -2.5, spiral: 0 } );
				p.rect( 142, 108, 290, 192 );
				[
					[ 176, 148, 96, 'green' ],
					[ 198, 172, 150, 'ink' ],
					[ 198, 196, 92, 'blue' ],
					[ 220, 220, 120, 'ink' ],
					[ 198, 244, 66, 'green' ],
					[ 176, 268, 52, 'ink' ],
				].forEach( ( [ x, y, len, c ] ) => p.line( x, y, x + len, y, { c, w: 5, jitter: 1 } ) );
				p.line( 262, 268, 278, 268, { c: 'red', w: 5, jitter: 0.6 } );
				p.poly( [ [ 142, 300 ], [ 432, 300 ], [ 492, 352 ], [ 82, 352 ] ], { close: true } );
				p.line( 248, 336, 326, 336, { w: 4 } );
				cube( p, 476, 96, 34, 'blue' );
				cube( p, 88, 184, 22, 'green' );
				p.star( 118, 80, 17, { c: 'blue', w: 4 } );
				p.star( 512, 214, 11, { c: 'green', w: 3.5 } );
				p.arrow( [ [ 452, 418 ], [ 488, 392 ], [ 528, 380 ] ], { c: 'ink', w: 4, head: 12 } );
			},
		},
		collab: {
			size: [ 440, 360 ],
			w: 5,
			draw( p ) {
				p.poly( [ [ 70, 24 ], [ 300, 24 ], [ 350, 74 ], [ 350, 336 ], [ 70, 336 ] ], { close: true } );
				p.poly( [ [ 300, 24 ], [ 300, 74 ], [ 350, 74 ] ], { w: 4 } );
				const lens = [ 200, 236, 150, 222, 182, 232, 120 ];
				lens.forEach( ( len, i ) => p.line( 100, 100 + i * 32, 100 + len, 100 + i * 32, { c: 'gray', w: 4, jitter: 1 } ) );
				p.hatch( { type: 'rect', x: 94, y: 182, w: 176, h: 26 }, { c: 'yellow', gap: 9, opacity: 0.5 } );
				p.line( 312, 116, 312, 146, { c: 'blue', w: 5, jitter: 0.5 } );
				p.rect( 312, 86, 66, 28, { c: 'blue', w: 3.5, jitter: 1 } );
				p.text( 'MAX', 321, 93, 15, { c: 'blue', w: 2.8 } );
				p.line( 270, 244, 270, 274, { c: 'green', w: 5, jitter: 0.5 } );
				p.rect( 270, 276, 70, 28, { c: 'green', w: 3.5, jitter: 1 } );
				p.text( 'YOU', 279, 283, 15, { c: 'green', w: 2.8 } );
				const arc = ( a0, a1 ) => {
					const pts = [];
					for ( let i = 0; i <= 6; i++ ) {
						const a = ( ( a0 + ( ( a1 - a0 ) * i ) / 6 ) * Math.PI ) / 180;
						pts.push( [ 396 + Math.cos( a ) * 30, 304 + Math.sin( a ) * 30 ] );
					}
					return pts;
				};
				p.arrow( arc( 200, 340 ), { c: 'red', w: 4, head: 11, jitter: 0.6 } );
				p.arrow( arc( 20, 160 ), { c: 'red', w: 4, head: 11, jitter: 0.6 } );
			},
		},
		clipboard: {
			size: [ 130, 120 ],
			w: 4,
			draw( p ) {
				p.rect( 28, 18, 76, 96 );
				p.rect( 48, 10, 36, 16, { w: 3.5 } );
				[ 46, 68, 90 ].forEach( ( y, i ) => {
					p.rect( 40, y - 7, 13, 13, { w: 3, jitter: 0.8 } );
					p.line( 62, y, 92, y, { w: 3.5, jitter: 0.8 } );
					if ( i < 2 ) {
						p.poly( [ [ 38, y - 2 ], [ 45, y + 6 ], [ 60, y - 13 ] ], { c: 'green', w: 4, jitter: 0.6 } );
					}
				} );
			},
		},
		inbox: {
			size: [ 130, 120 ],
			w: 4,
			draw( p ) {
				p.rect( 14, 34, 100, 70 );
				p.poly( [ [ 14, 34 ], [ 64, 76 ], [ 114, 34 ] ], { w: 4 } );
				p.ellipse( 112, 32, 13, 13, { c: 'red', w: 3.5 } );
				p.textCenter( '3', 112, 25, 14, { c: 'red', w: 3 } );
			},
		},
		grades: {
			size: [ 130, 120 ],
			w: 4,
			draw( p ) {
				p.rect( 20, 10, 72, 100 );
				p.text( 'A+', 30, 24, 32, { c: 'red', w: 4.5 } );
				p.line( 32, 78, 80, 78, { c: 'gray', w: 3.5 } );
				p.line( 32, 94, 68, 94, { c: 'gray', w: 3.5 } );
				p.curve( [ [ 96, 90 ], [ 98, 72 ], [ 108, 60 ], [ 118, 72 ], [ 120, 90 ] ], { w: 3.5, jitter: 0.6 } );
				p.line( 91, 91, 125, 91, { w: 3.5, jitter: 0.6 } );
				p.dot( 108, 99, { w: 7 } );
			},
		},
		calendar: {
			size: [ 130, 120 ],
			w: 4,
			draw( p ) {
				p.rect( 14, 22, 102, 88 );
				p.line( 14, 44, 116, 44, { w: 3.5 } );
				p.line( 38, 12, 38, 30, { w: 4 } );
				p.line( 92, 12, 92, 30, { w: 4 } );
				for ( let r = 0; r < 3; r++ ) {
					for ( let c = 0; c < 4; c++ ) {
						p.dot( 32 + c * 22, 62 + r * 18, { c: 'gray', w: 5 } );
					}
				}
				p.ellipse( 54, 80, 13, 11, { c: 'blue', w: 3.5 } );
				p.line( 92, 54, 104, 68, { c: 'green', w: 3.5, jitter: 0.5 } );
				p.line( 104, 54, 92, 68, { c: 'green', w: 3.5, jitter: 0.5 } );
			},
		},
		baseball: {
			size: [ 150, 120 ],
			w: 4,
			draw( p ) {
				p.ellipse( 56, 62, 40, 40, { turns: 1.02 } );
				const left = [ [ 34, 28 ], [ 26, 62 ], [ 34, 96 ] ];
				const right = [ [ 78, 28 ], [ 86, 62 ], [ 78, 96 ] ];
				p.curve( left, { c: 'red', w: 3, jitter: 0.5 } );
				p.curve( right, { c: 'red', w: 3, jitter: 0.5 } );
				for ( const [ x, y ] of [ [ 31, 40 ], [ 28, 54 ], [ 28, 70 ], [ 31, 84 ] ] ) {
					p.line( x - 4, y - 3, x + 4, y + 3, { c: 'red', w: 2.5, jitter: 0.3, over: 0 } );
				}
				for ( const [ x, y ] of [ [ 81, 40 ], [ 84, 54 ], [ 84, 70 ], [ 81, 84 ] ] ) {
					p.line( x - 4, y + 3, x + 4, y - 3, { c: 'red', w: 2.5, jitter: 0.3, over: 0 } );
				}
				[ 12, 21, 30 ].forEach( ( r ) => {
					const pts = [];
					for ( let i = 0; i <= 4; i++ ) {
						const a = ( ( -45 + ( 90 * i ) / 4 ) * Math.PI ) / 180;
						pts.push( [ 108 + Math.cos( a ) * r, 50 + Math.sin( a ) * r ] );
					}
					p.curve( pts, { c: 'blue', w: 3.5, jitter: 0.5 } );
				} );
			},
		},
		dice: {
			size: [ 150, 110 ],
			w: 4,
			draw( p ) {
				die( p, 48, 62, 52, -12, 5 );
				die( p, 112, 46, 44, 14, 3 );
			},
		},
		bulb: {
			size: [ 220, 250 ],
			w: 5,
			draw( p ) {
				[ -150, -118, -90, -62, -30 ].forEach( ( deg ) => {
					const a = ( deg * Math.PI ) / 180;
					p.line( 110 + Math.cos( a ) * 82, 98 + Math.sin( a ) * 82, 110 + Math.cos( a ) * 104, 98 + Math.sin( a ) * 104, {
						c: 'yellow',
						w: 5,
						jitter: 1,
					} );
				} );
				p.curve( [ [ 84, 162 ], [ 68, 130 ], [ 60, 94 ], [ 74, 58 ], [ 110, 42 ], [ 146, 58 ], [ 160, 94 ], [ 152, 130 ], [ 136, 162 ] ], {} );
				p.poly( [ [ 94, 142 ], [ 100, 112 ], [ 108, 130 ], [ 116, 112 ], [ 124, 142 ] ], { c: 'yellow', w: 4, jitter: 1 } );
				p.line( 84, 164, 136, 164, { w: 4.5 } );
				p.line( 88, 180, 132, 180, { w: 4.5 } );
				p.line( 94, 196, 126, 196, { w: 4.5 } );
				p.line( 103, 211, 117, 211, { w: 4.5 } );
			},
		},
		code: {
			size: [ 130, 90 ],
			w: 5,
			draw( p ) {
				p.poly( [ [ 46, 18 ], [ 16, 45 ], [ 46, 72 ] ] );
				p.line( 76, 10, 56, 80 );
				p.poly( [ [ 86, 18 ], [ 116, 45 ], [ 86, 72 ] ] );
			},
		},
		sparkles: {
			size: [ 130, 110 ],
			w: 4,
			draw( p ) {
				p.star( 58, 58, 34 );
				p.star( 106, 22, 13 );
				p.star( 110, 86, 9 );
			},
		},
		pencil: {
			size: [ 130, 110 ],
			w: 4,
			draw( p ) {
				const P = ( pts ) => xf( pts, -38, 22, 92 );
				p.curve( [ [ 22, 92 ], [ 12, 96 ], [ 6, 104 ], [ 18, 106 ] ], { c: 'gray', w: 3, jitter: 0.6 } );
				p.poly( P( [ [ 26, -10 ], [ 0, 0 ], [ 26, 10 ] ] ), { jitter: 0.8 } );
				p.poly( P( [ [ 26, -10 ], [ 102, -10 ], [ 102, 10 ], [ 26, 10 ] ] ), { jitter: 0.8 } );
				p.poly( P( [ [ 102, -10 ], [ 120, -10 ], [ 120, 10 ], [ 102, 10 ] ] ), { c: 'red', jitter: 0.8 } );
			},
		},
		chip: {
			size: [ 130, 120 ],
			w: 4,
			draw( p ) {
				p.rect( 34, 30, 62, 62 );
				p.rect( 51, 47, 28, 28, { w: 3.5, jitter: 1 } );
				for ( let k = 0; k < 3; k++ ) {
					const x = 46 + k * 19;
					const y = 42 + k * 19;
					p.line( x, 30, x, 16, { w: 3.5, jitter: 0.6, over: 0 } );
					p.line( x, 92, x, 106, { w: 3.5, jitter: 0.6, over: 0 } );
					p.line( 34, y, 20, y, { w: 3.5, jitter: 0.6, over: 0 } );
					p.line( 96, y, 110, y, { w: 3.5, jitter: 0.6, over: 0 } );
				}
			},
		},
		wp: {
			size: [ 120, 120 ],
			w: 4,
			draw( p ) {
				p.ellipse( 60, 60, 44, 44 );
				p.textCenter( 'W', 60, 42, 38, { w: 4.5 } );
			},
		},
		heart: {
			size: [ 120, 110 ],
			w: 4.5,
			draw( p ) {
				p.curve( heartPts( 60, 58, 1 ), { jitter: 1 } );
			},
		},
		family: {
			size: [ 440, 250 ],
			w: 4.5,
			draw( p ) {
				const ground = 236;
				const people = [
					{ x: 62, h: 206, c: 'blue' },
					{ x: 142, h: 194, c: 'red' },
					{ x: 220, h: 152, c: 'green' },
					{ x: 290, h: 128, c: 'purple' },
					{ x: 352, h: 104, c: 'ink' },
				];
				people.forEach( ( q ) => {
					q.hr = 12 + q.h * 0.035;
					q.hy = ground - q.h + q.hr;
					q.neck = q.hy + q.hr;
					q.hip = q.neck + q.h * 0.4;
					q.sh = q.neck + q.h * 0.07;
				} );
				people.forEach( ( q, i ) => {
					const prev = people[ i - 1 ];
					const next = people[ i + 1 ];
					p.ellipse( q.x, q.hy, q.hr, q.hr * 1.06, { c: q.c, w: 4, turns: 1.02 } );
					p.curve( [ [ q.x - q.hr * 0.4, q.hy + q.hr * 0.2 ], [ q.x, q.hy + q.hr * 0.5 ], [ q.x + q.hr * 0.4, q.hy + q.hr * 0.2 ] ], {
						c: q.c,
						w: 2.5,
						jitter: 0.3,
					} );
					p.line( q.x, q.neck, q.x, q.hip, { c: q.c, jitter: 1 } );
					const handL = prev ? [ ( prev.x + q.x ) / 2, ( prev.sh + q.sh ) / 2 + 30 ] : [ q.x - 32, q.sh + 40 ];
					const handR = next ? [ ( next.x + q.x ) / 2, ( next.sh + q.sh ) / 2 + 30 ] : [ q.x + 32, q.sh + 40 ];
					p.line( q.x, q.sh, handL[ 0 ], handL[ 1 ], { c: q.c, jitter: 1, over: 0 } );
					p.line( q.x, q.sh, handR[ 0 ], handR[ 1 ], { c: q.c, jitter: 1, over: 0 } );
					p.line( q.x, q.hip, q.x - 15, ground, { c: q.c, jitter: 1, over: 0 } );
					p.line( q.x, q.hip, q.x + 15, ground, { c: q.c, jitter: 1, over: 0 } );
				} );
				p.line( 20, ground + 4, 420, ground + 2, { c: 'gray', w: 3 } );
			},
		},
		ball: {
			size: [ 220, 140 ],
			w: 4.5,
			draw( p ) {
				const bat = xf(
					[ [ 0, -4 ], [ 60, -6 ], [ 112, -12 ], [ 136, -11 ], [ 140, 0 ], [ 136, 11 ], [ 112, 12 ], [ 60, 6 ], [ 0, 4 ] ],
					-28,
					22,
					126
				);
				p.poly( bat, { close: true, jitter: 0.8 } );
				p.poly( xf( [ [ -4, -9 ], [ -4, 9 ] ], -28, 22, 126 ), { w: 5, jitter: 0.5 } );
				p.ellipse( 186, 34, 21, 21, { turns: 1.02 } );
				p.curve( [ [ 175, 18 ], [ 170, 34 ], [ 175, 50 ] ], { c: 'red', w: 3, jitter: 0.4 } );
				p.curve( [ [ 197, 18 ], [ 202, 34 ], [ 197, 50 ] ], { c: 'red', w: 3, jitter: 0.4 } );
				p.line( 160, 52, 140, 62, { c: 'gray', w: 3.5 } );
				p.line( 166, 64, 150, 76, { c: 'gray', w: 3.5 } );
				p.line( 154, 40, 134, 46, { c: 'gray', w: 3.5 } );
			},
		},
		plane: {
			size: [ 230, 140 ],
			w: 4.5,
			draw( p ) {
				p.dashes( [ [ 8, 122 ], [ 48, 112 ], [ 82, 82 ], [ 66, 52 ], [ 42, 66 ], [ 58, 94 ], [ 102, 92 ], [ 132, 62 ] ], { c: 'gray', w: 3.5 } );
				p.poly( [ [ 142, 44 ], [ 220, 16 ], [ 170, 64 ] ], { close: true, jitter: 1 } );
				p.poly( [ [ 170, 64 ], [ 220, 16 ], [ 180, 92 ], [ 170, 64 ] ], { jitter: 1 } );
			},
		},
		gear: {
			size: [ 130, 130 ],
			w: 4.5,
			draw( p ) {
				const pts = [];
				const n = 32;
				for ( let i = 0; i < n; i++ ) {
					const a = ( i / n ) * Math.PI * 2;
					const r = i % 4 < 2 ? 50 : 39;
					pts.push( [ 65 + Math.cos( a ) * r, 65 + Math.sin( a ) * r ] );
				}
				p.poly( pts, { close: true, jitter: 0.8, bow: 0.3 } );
				p.ellipse( 65, 65, 15, 15, { c: 'blue', turns: 1.02 } );
				p.star( 116, 16, 10, { c: 'yellow', w: 3.5 } );
			},
		},
		kc: {
			size: [ 140, 124 ],
			w: 4.5,
			draw( p ) {
				p.curve( heartPts( 70, 66, 1.3 ), { c: 'red', jitter: 1 } );
				p.textCenter( 'KC', 70, 46, 30, { c: 'ink', w: 4.5 } );
			},
		},
		bubble: {
			size: [ 300, 230 ],
			w: 5,
			draw( p ) {
				p.ellipse( 150, 98, 124, 78, { turns: 0.96, start: 1.95, spiral: 0.02 } );
				p.poly( [ [ 100, 168 ], [ 72, 220 ], [ 140, 174 ] ], { jitter: 1.5 } );
				p.textCenter( 'HI!', 150, 64, 66, { c: 'blue', w: 8 } );
			},
		},
		down: {
			size: [ 80, 130 ],
			w: 4.5,
			draw( p ) {
				p.arrow( [ [ 40, 6 ], [ 28, 42 ], [ 50, 78 ], [ 40, 120 ] ], { head: 16 } );
			},
		},
	};

	/* ------------------------------------------------------------------ *
	 * Frames
	 * ------------------------------------------------------------------ */

	function inkOf( el ) {
		const host = el.closest( '[data-ink]' );
		const c = host ? host.dataset.ink : 'ink';
		return COLORS[ c ] ? c : 'ink';
	}

	function buildTitle( el, seed ) {
		if ( ! el.dataset.text ) {
			el.dataset.text = el.textContent.trim();
		}
		const text = el.dataset.lines ? el.dataset.lines.replace( /\|/g, ' ' ) : el.dataset.text;
		if ( ! canLetter( text ) ) {
			el.classList.remove( 'is-lettered' );
			return null;
		}
		if ( ! el.querySelector( '.title-sr' ) ) {
			const sr = doc.createElement( 'span' );
			sr.className = 'title-sr screen-reader-text';
			sr.textContent = el.dataset.text;
			el.textContent = '';
			el.appendChild( sr );
		}
		el.classList.add( 'is-lettered' );
		const fs = parseFloat( getComputedStyle( el ).fontSize ) || 32;
		const unit = ( fs * 0.75 ) / 100;
		const avail = Math.max( 200, el.clientWidth / unit );
		const lines = el.dataset.lines ? el.dataset.lines.split( '|' ).map( ( s ) => normText( s ) ) : wrapWords( text, avail );
		const pad = 18;
		const lh = 136;
		const widths = lines.map( textUnits );
		const inner = Math.max( ...widths );
		const W = inner + pad * 2;
		const H = ( lines.length - 1 ) * lh + 100 + pad * 2 + 10;
		const svg = svgEl( 'svg', {
			class: 'title-ink gen',
			viewBox: `${ -pad } ${ -pad } ${ W } ${ H }`,
			'aria-hidden': 'true',
			focusable: 'false',
		} );
		svg.style.width = `${ f3( W * 0.0075 ) }em`;
		svg.style.aspectRatio = `${ W } / ${ H }`;
		el.appendChild( svg );
		const align = getComputedStyle( el ).textAlign;
		const pen = new Pen( svg, seed, { c: inkOf( el ), speed: 1.8 } );
		lines.forEach( ( line, i ) => {
			let x = 0;
			if ( align === 'center' ) {
				x = ( inner - widths[ i ] ) / 2;
			} else if ( align === 'right' || align === 'end' ) {
				x = inner - widths[ i ];
			}
			drawLetters( pen, line, x, i * lh, 100, { w: +el.dataset.weight || 12.5 } );
		} );
		return pen;
	}

	function buildDoodle( el, seed ) {
		const def = DOODLES[ el.dataset.doodle ];
		if ( ! def ) {
			return null;
		}
		const [ w, h ] = def.size;
		const svg = svgEl( 'svg', {
			class: 'doodle-ink gen',
			viewBox: `0 0 ${ w } ${ h }`,
			'aria-hidden': 'true',
			focusable: 'false',
		} );
		svg.style.aspectRatio = `${ w } / ${ h }`;
		el.appendChild( svg );
		const pen = new Pen( svg, seed, { c: inkOf( el ), w: def.w || 5 } );
		def.draw( pen, el.dataset );
		return pen;
	}

	function center( r ) {
		return [ r.x + r.w / 2, r.y + r.h / 2 ];
	}

	/** Point where the ray from a rect's centre toward `to` leaves the rect, pushed out by `gap`. */
	function edgePoint( r, to, gap ) {
		const [ cx, cy ] = center( r );
		const dx = to[ 0 ] - cx;
		const dy = to[ 1 ] - cy;
		const len = Math.hypot( dx, dy ) || 1;
		const t = Math.min( dx ? Math.abs( r.w / 2 / dx ) : Infinity, dy ? Math.abs( r.h / 2 / dy ) : Infinity );
		return [ cx + dx * t + ( dx / len ) * gap, cy + dy * t + ( dy / len ) * gap ];
	}

	function drawDecos( pen, el, list, r ) {
		const pad = el.dataset.pad != null ? +el.dataset.pad : 10;
		const fs = parseFloat( getComputedStyle( el ).fontSize ) || 20;
		const { x, y, w, h } = r;
		for ( const deco of list ) {
			switch ( deco ) {
				case 'box':
					pen.rect( x - pad, y - pad, w + pad * 2, h + pad * 2, { w: 4.5 } );
					break;
				case 'hatch':
					pen.hatch( { type: 'rect', x: x - pad * 0.5, y: y - pad * 0.5, w: w + pad, h: h + pad }, { c: el.dataset.fill || pen.c, gap: 14 } );
					break;
				case 'hatch-round':
					pen.hatch(
						{ type: 'ellipse', cx: x + w / 2, cy: y + h / 2, rx: w / 2 + pad, ry: h / 2 + pad },
						{ c: el.dataset.fill || pen.c, gap: 16, opacity: 0.26 }
					);
					break;
				case 'ring':
				case 'circle':
					pen.ellipse( x + w / 2, y + h / 2, w / 2 + pad * 1.1, h / 2 + pad * 0.9, { w: 4 } );
					break;
				case 'highlight': {
					const hy = y + h * 0.58;
					pen.stroke( dLine( pen.r, x - 4, hy, x + w + 4, hy - 2, { bow: 0.4, jitter: 1.5 } ), {
						c: el.dataset.fill || 'yellow',
						w: h * 0.66,
						opacity: 0.42,
						speed: 1.6,
						cls: 'ink-hl',
					} );
					break;
				}
				case 'underline':
					pen.curve(
						[
							[ x - 4, y + h + 3 ],
							[ x + w * 0.5, y + h + 7 ],
							[ x + w + 6, y + h + 1 ],
						],
						{ w: 4.5 }
					);
					break;
				case 'dot':
					pen.dot( x + fs * 0.3, y + fs * 0.72, { w: fs * 0.42 } );
					break;
				case 'check':
					pen.poly(
						[
							[ x - fs * 1.2, y + fs * 0.6 ],
							[ x - fs * 0.85, y + fs * 0.95 ],
							[ x - fs * 0.25, y + fs * 0.1 ],
						],
						{ w: 5 }
					);
					break;
			}
		}
	}

	function drawLink( pen, frame, el, local ) {
		const find = ( sel ) => {
			try {
				return frame.querySelector( sel );
			} catch ( e ) {
				return null; // Not a valid selector: skip this arrow, keep the board.
			}
		};
		const [ from, to ] = el.dataset.link.trim().split( /\s+/ ).map( find );
		if ( ! from || ! to || ! from.getClientRects().length || ! to.getClientRects().length ) {
			return;
		}
		const ra = local( from );
		const rb = local( to );
		const gap = el.dataset.gap != null ? +el.dataset.gap : 14;
		const p1 = edgePoint( ra, center( rb ), gap );
		const p2 = edgePoint( rb, center( ra ), gap );
		const dx = p2[ 0 ] - p1[ 0 ];
		const dy = p2[ 1 ] - p1[ 1 ];
		const len = Math.hypot( dx, dy ) || 1;
		const [ ax, ay ] = center( ra );
		const [ bx, by ] = center( rb );
		// Too close for a real arrow, or the gaps flipped it backwards: draw nothing.
		if ( len < 60 || dx * ( bx - ax ) + dy * ( by - ay ) <= 0 ) {
			return;
		}
		const bend = ( el.dataset.bend != null ? +el.dataset.bend : 0.08 ) * len;
		const mid = [ ( p1[ 0 ] + p2[ 0 ] ) / 2 - ( dy / len ) * bend, ( p1[ 1 ] + p2[ 1 ] ) / 2 + ( dx / len ) * bend ];
		pen.arrow( [ p1, mid, p2 ], { w: 4.5, head: 15 } );
	}

	const DRAWN = '[data-title],[data-write],[data-deco],[data-doodle],[data-link],[data-pop]';

	function buildFrame( F ) {
		const frame = F.el;
		frame.querySelectorAll( '.gen' ).forEach( ( n ) => n.remove() );
		frame.querySelectorAll( '[data-pop]' ).forEach( ( n ) => {
			n.style.opacity = '';
			n.style.transform = '';
		} );

		const seedBase = hashStr( frame.id || `frame-${ F.i }` );
		const entries = [];
		frame.querySelectorAll( DRAWN ).forEach( ( el, idx ) => {
			if ( ! el.getClientRects().length ) {
				return;
			}
			const e = { el, seed: seedBase + idx * 7919 };
			if ( el.hasAttribute( 'data-title' ) ) {
				e.title = buildTitle( el, e.seed );
			}
			if ( el.hasAttribute( 'data-doodle' ) ) {
				e.doodle = buildDoodle( el, e.seed );
			}
			entries.push( e );
		} );

		// Layout is final now; measure in unscaled frame coordinates.
		const fr = frame.getBoundingClientRect();
		const k = fr.width / frame.offsetWidth || 1;
		const local = ( el ) => {
			const r = el.getBoundingClientRect();
			return { x: ( r.left - fr.left ) / k, y: ( r.top - fr.top ) / k, w: r.width / k, h: r.height / k };
		};
		const ink = svgEl( 'svg', {
			class: 'frame-ink gen',
			'aria-hidden': 'true',
			focusable: 'false',
			viewBox: `0 0 ${ frame.offsetWidth } ${ frame.offsetHeight }`,
		} );
		frame.prepend( ink );

		for ( const e of entries ) {
			const el = e.el;
			const decos = ( el.dataset.deco || '' ).split( /\s+/ ).filter( Boolean );
			const c = inkOf( el );
			if ( decos.length ) {
				const r = local( el );
				const pre = decos.filter( ( d ) => PRE.has( d ) );
				const post = decos.filter( ( d ) => ! PRE.has( d ) );
				if ( pre.length ) {
					e.pre = new Pen( ink, e.seed + 1, { c } );
					drawDecos( e.pre, el, pre, r );
				}
				if ( post.length ) {
					e.post = new Pen( ink, e.seed + 2, { c } );
					drawDecos( e.post, el, post, r );
				}
			}
			if ( el.dataset.link ) {
				e.link = new Pen( ink, e.seed + 3, { c } );
				drawLink( e.link, frame, el, local );
			}
		}

		const items = [];
		for ( const e of entries ) {
			const el = e.el;
			items.push( ...itemsOf( e.pre, k ), ...itemsOf( e.link, k ), ...itemsOf( e.title, k ), ...itemsOf( e.doodle, k ) );
			if ( el.hasAttribute( 'data-write' ) || ( el.hasAttribute( 'data-title' ) && ! e.title ) ) {
				items.push( wordsItem( el, el.dataset.ink && ! el.dataset.deco && COLORS[ el.dataset.ink ] ? el.dataset.ink : 'ink' ) );
			}
			if ( el.hasAttribute( 'data-pop' ) ) {
				items.push( popItem( el ) );
			}
			items.push( ...itemsOf( e.post, k ) );
		}
		F.tl = new Timeline( items );
	}

	/* ------------------------------------------------------------------ *
	 * Marker cursor
	 * ------------------------------------------------------------------ */

	const marker = doc.createElement( 'div' );
	marker.className = 'board-marker';
	marker.setAttribute( 'aria-hidden', 'true' );
	marker.innerHTML =
		'<svg viewBox="-26 -26 176 196" width="176" height="196">' +
		'<g transform="rotate(50)">' +
		'<path d="M-1 0L16-6.5V6.5Z" class="mk-color"/>' +
		'<rect x="14" y="-10" width="20" height="20" rx="3" fill="#cdd2d8"/>' +
		'<rect x="32" y="-14" width="132" height="28" rx="7" fill="#f7f8f9" stroke="#b6bcc4" stroke-width="2"/>' +
		'<rect x="60" y="-14" width="62" height="28" class="mk-color"/>' +
		'<rect x="158" y="-15.5" width="24" height="31" rx="6" class="mk-color"/>' +
		'<path d="M40-7.5H154" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".85"/>' +
		'</g></svg>';
	let markerOn = false;
	let markerColor = '';

	function showMarker( t, scale ) {
		if ( ! t || ! t.pt || ! Number.isFinite( t.pt.x ) ) {
			if ( markerOn ) {
				marker.classList.remove( 'is-on' );
				markerOn = false;
			}
			return;
		}
		if ( t.color !== markerColor ) {
			markerColor = t.color;
			marker.style.setProperty( '--mc', COLORS[ t.color ] || COLORS.ink );
		}
		marker.style.transform = `translate3d(${ f( t.pt.x ) }px, ${ f( t.pt.y ) }px, 0) scale(${ f3( scale ) })`;
		if ( ! markerOn ) {
			marker.classList.add( 'is-on' );
			markerOn = true;
		}
	}

	/* ------------------------------------------------------------------ *
	 * Shared state
	 * ------------------------------------------------------------------ */

	const board = wrap.querySelector( '.board' );
	const stage = wrap.querySelector( '.board-stage' );
	const scroller = wrap.querySelector( '.board-scroll' );
	const F = [ ...board.querySelectorAll( '.frame' ) ].map( ( el, i ) => ( {
		el,
		i,
		title: el.dataset.chapter || el.id,
		x: +el.dataset.x || 0,
		y: +el.dataset.y || 0,
	} ) );

	if ( ! F.length || ! board || ! stage || ! scroller ) {
		bail();
		return;
	}

	const S = {
		mode: null,
		u: 0,
		introP: 0,
		introStarted: false,
		unitPx: 800,
		totalU: 1,
		scrollerTop: 0,
		stageH: 0,
		cam: { cx: 0, cy: 0, s: 1 },
		fits: [],
		fitAll: null,
		BW: 0,
		BH: 0,
		segs: [],
		connectors: [],
		overview: null,
		zoomA: 0,
		zoomB: 0,
		moving: false,
		playing: false,
		lastW: 0,
		raf: 0,
		io: null,
		hud: null,
		printPrev: null,
	};

	/* ------------------------------------------------------------------ *
	 * Board mode
	 * ------------------------------------------------------------------ */

	const MARGIN = 620;

	function layoutBoard() {
		const minX = Math.min( ...F.map( ( fr ) => fr.x ) );
		const minY = Math.min( ...F.map( ( fr ) => fr.y ) );
		for ( const fr of F ) {
			fr.w = fr.el.offsetWidth;
			fr.h = fr.el.offsetHeight;
			fr.bx = fr.x - minX + MARGIN;
			fr.by = fr.y - minY + MARGIN;
			fr.el.style.left = `${ fr.bx }px`;
			fr.el.style.top = `${ fr.by }px`;
			fr.cx = fr.bx + fr.w / 2;
			fr.cy = fr.by + fr.h / 2;
		}
		S.BW = Math.max( ...F.map( ( fr ) => fr.bx + fr.w ) ) + MARGIN;
		S.BH = Math.max( ...F.map( ( fr ) => fr.by + fr.h ) ) + MARGIN;
		board.style.width = `${ S.BW }px`;
		board.style.height = `${ S.BH }px`;
	}

	/** The box around each frame's visible content, in unscaled frame coordinates. */
	function measureContent() {
		for ( const fr of F ) {
			const fb = fr.el.getBoundingClientRect();
			const k = fb.width / fr.el.offsetWidth || 1;
			let x0 = Infinity;
			let y0 = Infinity;
			let x1 = -Infinity;
			let y1 = -Infinity;
			for ( const child of fr.el.children ) {
				if ( child.matches( '.frame-ink, .stack-only, [data-link]' ) ) {
					continue;
				}
				const r = child.getBoundingClientRect();
				if ( ! r.width && ! r.height ) {
					continue;
				}
				x0 = Math.min( x0, r.left );
				y0 = Math.min( y0, r.top );
				x1 = Math.max( x1, r.right );
				y1 = Math.max( y1, r.bottom );
			}
			fr.content =
				x0 === Infinity ? null : { x: ( x0 - fb.left ) / k, y: ( y0 - fb.top ) / k, w: ( x1 - x0 ) / k, h: ( y1 - y0 ) / k };
		}
	}

	function computeFits() {
		S.stageH = stage.clientHeight || window.innerHeight;
		const vw = window.innerWidth;
		const availW = vw - SIDE_SPACE * 2;
		S.fits = F.map( ( fr, i ) => {
			const top = i === 0 ? TOP_SPACE : TOP_SPACE_SCROLLED;
			const availH = S.stageH - top - BOTTOM_SPACE;
			const whole = Math.min( availW / ( fr.w + 40 ), availH / ( fr.h + 20 ) );
			const c = fr.content;
			if ( ! c ) {
				return { cx: fr.cx, cy: fr.cy, top, s: whole };
			}
			// Fit the content (plus room for its marker boxes), but never zoom in further
			// than the whole frame would on a big screen.
			const snug = Math.min( availW / ( c.w + 60 ), availH / ( c.h + 50 ) );
			return {
				cx: fr.bx + c.x + c.w / 2,
				cy: fr.by + c.y + c.h / 2,
				top,
				s: Math.min( snug, Math.max( whole, FIT_CAP ) ),
			};
		} );
		const inset = MARGIN * 0.35;
		S.fitAll = {
			top: TOP_SPACE_SCROLLED,
			cx: S.BW / 2,
			cy: S.BH / 2 + inset * 0.15,
			s: Math.min( ( vw - 48 ) / ( S.BW - inset * 1.2 ), ( S.stageH - TOP_SPACE_SCROLLED - BOTTOM_SPACE + 60 ) / ( S.BH - inset * 0.6 ) ),
		};
	}

	function applyCamera( cam ) {
		S.cam = cam;
		const sx = window.innerWidth / 2;
		const top = cam.top ?? TOP_SPACE;
		const sy = top + ( S.stageH - top - BOTTOM_SPACE ) / 2;
		const tx = sx - cam.cx * cam.s;
		const ty = sy - cam.cy * cam.s;
		board.style.transform = `translate3d(${ tx.toFixed( 2 ) }px, ${ ty.toFixed( 2 ) }px, 0) scale(${ cam.s.toFixed( 5 ) })`;
		syncFocusScale();
	}

	/* Keep the focus ring about 3 screen px wide whatever the camera scale (see board.css). */
	function syncFocusScale() {
		const el = doc.activeElement;
		if ( el && el !== doc.body && board.contains( el ) ) {
			el.style.setProperty( '--cam-s', f3( Math.max( S.cam.s, 0.05 ) ) );
		}
	}

	function boardEdge( svg ) {
		const g = svgEl( 'g', { class: 'board-surface' }, svg );
		const inset = MARGIN * 0.35;
		const x = inset;
		const y = inset;
		const w = S.BW - inset * 2;
		const h = S.BH - inset * 2;
		const defs = svgEl( 'defs', {}, g );
		const metal = svgEl( 'linearGradient', { id: 'wb-metal', x1: '0', y1: '0', x2: '0', y2: '1' }, defs );
		svgEl( 'stop', { offset: '0', 'stop-color': '#eef0f2' }, metal );
		svgEl( 'stop', { offset: '.5', 'stop-color': '#c3c8ce' }, metal );
		svgEl( 'stop', { offset: '1', 'stop-color': '#9ea4ab' }, metal );
		const sheen = svgEl( 'linearGradient', { id: 'wb-sheen', x1: '0', y1: '0', x2: '1', y2: '1' }, defs );
		svgEl( 'stop', { offset: '0', 'stop-color': '#ffffff' }, sheen );
		svgEl( 'stop', { offset: '.45', 'stop-color': '#fbfbf9' }, sheen );
		svgEl( 'stop', { offset: '1', 'stop-color': '#f1f2ef' }, sheen );
		svgEl( 'rect', { x: x + 14, y: y + 26, width: w, height: h, rx: 26, fill: 'rgba(40,40,30,.12)' }, g );
		svgEl( 'rect', { x, y, width: w, height: h, rx: 22, fill: 'url(#wb-sheen)', stroke: 'url(#wb-metal)', 'stroke-width': 44 }, g );
		svgEl( 'rect', { x: x + 23, y: y + 23, width: w - 46, height: h - 46, rx: 6, fill: 'none', stroke: 'rgba(0,0,0,.08)', 'stroke-width': 3 }, g );
		// Marker tray with a few markers and an eraser resting on it.
		const ty = y + h + 18;
		const tx = x + w * 0.56;
		const tw = w * 0.34;
		svgEl( 'rect', { x: tx, y: ty, width: tw, height: 48, rx: 10, fill: 'url(#wb-metal)' }, g );
		const markers = [ 'blue', 'green', 'red', 'ink' ];
		markers.forEach( ( c, i ) => {
			const mx = tx + 70 + i * 260;
			const my = ty - 30;
			svgEl( 'rect', { x: mx, y: my, width: 220, height: 34, rx: 9, fill: '#f6f7f8', stroke: '#b6bcc4', 'stroke-width': 3 }, g );
			svgEl( 'rect', { x: mx + 166, y: my - 2, width: 60, height: 38, rx: 9, fill: COLORS[ c ] }, g );
			svgEl( 'rect', { x: mx + 40, y: my, width: 80, height: 34, fill: COLORS[ c ], opacity: 0.9 }, g );
		} );
		const ex = tx + tw - 360;
		svgEl( 'rect', { x: ex, y: ty - 64, width: 300, height: 68, rx: 12, fill: '#3b3f45' }, g );
		svgEl( 'rect', { x: ex, y: ty - 18, width: 300, height: 22, rx: 6, fill: '#c9c2b4' }, g );
	}

	function ghostMarks( svg ) {
		const g = svgEl( 'g', { class: 'board-ghosts' }, svg );
		const pen = new Pen( g, 9001, { c: 'gray', w: 14 } );
		const r = pen.r;
		const words = [ 'TODO', 'SHIP IT', 'WHY?', 'MVP', 'V2', 'IDEAS', 'ASK MAX', 'Q3', 'DONE', 'API' ];
		const clear = ( x, y ) => F.every( ( fr ) => x < fr.bx - 260 || x > fr.bx + fr.w + 40 || y < fr.by - 200 || y > fr.by + fr.h + 40 );
		for ( let i = 0; i < 26; i++ ) {
			let x = 0;
			let y = 0;
			let tries = 0;
			do {
				x = MARGIN * 0.6 + r() * ( S.BW - MARGIN * 1.2 );
				y = MARGIN * 0.6 + r() * ( S.BH - MARGIN * 1.2 );
			} while ( ! clear( x, y ) && ++tries < 40 );
			if ( ! clear( x, y ) ) {
				continue;
			}
			const kind = i % 3;
			if ( kind === 0 ) {
				pen.text( words[ i % words.length ], x, y, 70 + r() * 80, { c: 'gray', w: 12, tilt: 6 } );
			} else if ( kind === 1 ) {
				pen.ellipse( x, y, 60 + r() * 140, 40 + r() * 90, { c: 'gray', w: 10 } );
			} else {
				const pts = [];
				for ( let j = 0; j < 6; j++ ) {
					pts.push( [ x + j * ( 50 + r() * 50 ), y + jit( r, 40 ) ] );
				}
				pen.curve( pts, { c: 'gray', w: 12 } );
			}
		}
	}

	function buildBoardInk() {
		board.querySelectorAll( '.board-gen' ).forEach( ( n ) => n.remove() );
		const svg = svgEl( 'svg', {
			class: 'board-ink board-gen',
			viewBox: `0 0 ${ S.BW } ${ S.BH }`,
			width: S.BW,
			height: S.BH,
			'aria-hidden': 'true',
			focusable: 'false',
		} );
		board.prepend( svg );
		boardEdge( svg );
		ghostMarks( svg );

		const ink = svgEl( 'g', {}, svg );
		const k = S.cam.s || 1;
		S.connectors = [];
		for ( let i = 0; i < F.length - 1; i++ ) {
			const a = F[ i ];
			const b = F[ i + 1 ];
			const ra = { x: a.bx, y: a.by, w: a.w, h: a.h };
			const rb = { x: b.bx, y: b.by, w: b.w, h: b.h };
			const p1 = edgePoint( ra, [ b.cx, b.cy ], 40 );
			const p2 = edgePoint( rb, [ a.cx, a.cy ], 56 );
			const dx = p2[ 0 ] - p1[ 0 ];
			const dy = p2[ 1 ] - p1[ 1 ];
			const len = Math.hypot( dx, dy ) || 1;
			const bend = ( i % 2 ? 1 : -1 ) * 0.16 * len;
			const mid = [ ( p1[ 0 ] + p2[ 0 ] ) / 2 - ( dy / len ) * bend, ( p1[ 1 ] + p2[ 1 ] ) / 2 + ( dx / len ) * bend ];
			const pen = new Pen( ink, 4242 + i * 131, { c: 'ink', w: 11 } );
			const shaft = pen.arrow( [ p1, mid, p2 ], { head: 54, jitter: 5 } );
			const shaftLen = shaft.getTotalLength();
			const samples = [];
			for ( let s = 0; s <= 48; s++ ) {
				const pt = shaft.getPointAtLength( ( shaftLen * s ) / 48 );
				samples.push( [ pt.x, pt.y ] );
			}
			S.connectors.push( {
				tl: new Timeline( itemsOf( pen, k ) ),
				pointAt( q ) {
					const idx = clamp( q ) * 48;
					const lo = Math.floor( idx );
					const hi = Math.min( 48, lo + 1 );
					const t = idx - lo;
					return [ lerp( samples[ lo ][ 0 ], samples[ hi ][ 0 ], t ), lerp( samples[ lo ][ 1 ], samples[ hi ][ 1 ], t ) ];
				},
			} );
		}

		// "The whole picture" lettering in the empty corner next to the last frame.
		const last = F[ F.length - 1 ];
		const ov = new Pen( ink, 777, { c: 'blue', w: 16 } );
		const lx = last.bx - 2050;
		const ly = last.by + 170;
		const wide = ov.text( STRINGS.whole.toUpperCase() + '.', lx, ly, 150, { w: 17, speed: 1.4 } );
		ov.curve(
			[
				[ lx - 10, ly + 210 ],
				[ lx + wide * 0.5, ly + 228 ],
				[ lx + wide + 20, ly + 200 ],
			],
			{ c: 'green', w: 12 }
		);
		ov.arrow(
			[
				[ lx + wide * 0.62, ly + 290 ],
				[ lx + wide * 0.86, ly + 420 ],
				[ last.bx - 90, ly + 360 ],
			],
			{ c: 'red', w: 11, head: 40 }
		);
		S.overview = canLetter( STRINGS.whole ) ? new Timeline( itemsOf( ov, k ) ) : new Timeline( [] );
		if ( ! canLetter( STRINGS.whole ) ) {
			ov.strokes.forEach( ( s ) => s.path.remove() );
		}
	}

	function buildSegments() {
		S.segs = [];
		let u = 0;
		F.forEach( ( fr, i ) => {
			fr.drawA = u;
			u += i === 0 ? 0 : clamp( fr.tl.total * 0.17, 1.1, 2.6 );
			fr.drawB = u;
			u += i === 0 ? 0.35 : 0.6;
			fr.holdB = u;
			S.segs.push( { type: 'dwell', i, a: fr.drawA, b: u } );
			if ( i < F.length - 1 ) {
				fr.travelA = u;
				S.segs.push( { type: 'travel', i, a: u, b: u + TRAVEL } );
				u += TRAVEL;
				fr.travelB = u;
			}
		} );
		S.zoomA = u;
		u += ZOOM;
		S.zoomB = u;
		S.segs.push( { type: 'zoom', a: S.zoomA, b: u } );
		S.segs.push( { type: 'end', a: u, b: u + 0.5 } );
		u += 0.5;
		S.totalU = u;
	}

	function layoutScroll() {
		S.unitPx = Math.round( clamp( window.innerHeight * 0.85, 460, 900 ) );
		scroller.style.height = `${ Math.round( S.totalU * S.unitPx + S.stageH ) }px`;
		S.scrollerTop = scroller.getBoundingClientRect().top + window.scrollY;
	}

	const segAt = ( u ) => S.segs.find( ( s ) => u >= s.a && u < s.b ) || S.segs[ S.segs.length - 1 ];
	const yForU = ( u ) => S.scrollerTop + u * S.unitPx;

	function cameraAt( u, seg ) {
		if ( seg.type === 'dwell' ) {
			return S.fits[ seg.i ];
		}
		if ( seg.type === 'travel' ) {
			const t = clamp( ( u - seg.a ) / ( seg.b - seg.a ) );
			const e = easeInOut( t );
			const A = S.fits[ seg.i ];
			const B = S.fits[ seg.i + 1 ];
			const tip = S.connectors[ seg.i ].pointAt( t / 0.88 );
			const pull = 0.4 * Math.sin( Math.PI * t );
			return {
				top: lerp( A.top, B.top, e ),
				cx: lerp( lerp( A.cx, B.cx, e ), tip[ 0 ], pull ),
				cy: lerp( lerp( A.cy, B.cy, e ), tip[ 1 ], pull ),
				s: Math.exp( lerp( Math.log( A.s ), Math.log( B.s ), e ) ) * ( 1 - DIP * Math.sin( Math.PI * t ) ),
			};
		}
		const A = S.fits[ F.length - 1 ];
		const B = S.fitAll;
		const t = seg.type === 'end' ? 1 : easeInOut( clamp( ( u - S.zoomA ) / ( S.zoomB - S.zoomA ) ) );
		return {
			top: lerp( A.top, B.top, t ),
			cx: lerp( A.cx, B.cx, t ),
			cy: lerp( A.cy, B.cy, t ),
			s: Math.exp( lerp( Math.log( A.s ), Math.log( B.s ), t ) ),
		};
	}

	function updateBoard() {
		const u = clamp( ( window.scrollY - S.scrollerTop ) / S.unitPx, 0, S.totalU );
		S.u = u;
		if ( u > F[ 0 ].holdB * 0.5 && ! S.playing ) {
			S.introP = 1;
		}

		const seg = segAt( u );
		applyCamera( cameraAt( u, seg ) );

		F.forEach( ( fr, i ) => {
			const p = i === 0 ? Math.max( S.introP, u >= fr.holdB ? 1 : 0 ) : clamp( ( u - fr.drawA ) / ( fr.drawB - fr.drawA ) );
			fr.tl.set( p );
		} );
		S.connectors.forEach( ( c, i ) => c.tl.set( clamp( ( u - F[ i ].travelA ) / ( TRAVEL * 0.88 ) ) ) );
		if ( S.overview ) {
			// Letter "The whole picture" only once the zoom-out has brought it on screen.
			S.overview.set( clamp( ( u - S.zoomA - ZOOM * 0.7 ) / ( ZOOM * 0.3 + OVERVIEW_TAIL ) ) );
		}

		const moving = seg.type === 'travel' || seg.type === 'zoom';
		if ( moving !== S.moving ) {
			S.moving = moving;
			board.classList.toggle( 'is-moving', moving );
		}
		root.classList.toggle( 'board-overview', u >= S.zoomB - 0.15 );

		let tip = null;
		for ( const tl of [ ...S.connectors.map( ( c ) => c.tl ), S.overview, ...F.map( ( fr ) => fr.tl ) ] ) {
			tip = tl && tl.tip();
			if ( tip ) {
				break;
			}
		}
		showMarker( tip, clamp( S.cam.s * 1.25, 0.42, 1.25 ) );
		updateHud( u );
	}

	function scheduleBoard() {
		if ( ! S.raf ) {
			S.raf = requestAnimationFrame( () => {
				S.raf = 0;
				if ( S.mode === 'board' ) {
					updateBoard();
				}
			} );
		}
	}

	function runIntro() {
		if ( S.introStarted ) {
			return;
		}
		S.introStarted = true;
		const start = now();
		const dur = clamp( F[ 0 ].tl.total * 300, 2400, 4600 );
		const tick = () => {
			if ( S.mode !== 'board' && S.mode !== 'stack' ) {
				return;
			}
			if ( S.introP < 1 ) {
				S.introP = clamp( ( now() - start ) / dur );
			}
			if ( S.mode === 'board' ) {
				scheduleBoard();
			} else {
				F[ 0 ].tl.set( Math.max( S.introP, F[ 0 ].tl.p ) );
				showMarker( F[ 0 ].tl.tip(), 0.62 );
			}
			if ( S.introP < 1 ) {
				requestAnimationFrame( tick );
			} else if ( S.mode === 'stack' ) {
				F[ 0 ].played = true;
				showMarker( null );
			}
		};
		requestAnimationFrame( tick );
	}

	/** Scroll so frame `i` is fully drawn and centred. */
	function goTo( i, smooth = true ) {
		if ( S.mode !== 'board' ) {
			F[ i ].el.scrollIntoView( { behavior: smooth ? 'smooth' : 'auto', block: 'start' } );
			return;
		}
		if ( i === 0 ) {
			S.introP = 1;
		}
		const fr = F[ i ];
		const u = fr.drawB + Math.min( 0.25, ( fr.holdB - fr.drawB ) * 0.5 );
		window.scrollTo( { top: Math.round( yForU( u ) ), behavior: smooth ? 'smooth' : 'auto' } );
	}

	/* ------------------------------------------------------------------ *
	 * Chapter bar + autoplay
	 * ------------------------------------------------------------------ */

	const ICON_PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5 19 12 7 19.5Z"/></svg>';
	const ICON_PAUSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/></svg>';

	function buildHud() {
		if ( S.hud ) {
			return;
		}
		const hud = doc.createElement( 'nav' );
		hud.className = 'board-hud';
		hud.setAttribute( 'aria-label', STRINGS.nav );

		const play = doc.createElement( 'button' );
		play.type = 'button';
		play.className = 'hud-play';
		play.setAttribute( 'aria-label', STRINGS.play );
		play.innerHTML = ICON_PLAY;
		play.addEventListener( 'click', () => ( S.playing ? stop() : play_() ) );

		const list = doc.createElement( 'ol' );
		list.className = 'hud-list';
		const segs = F.map( ( fr, i ) => {
			const li = doc.createElement( 'li' );
			const b = doc.createElement( 'button' );
			b.type = 'button';
			b.className = 'hud-seg';
			b.setAttribute( 'aria-label', fr.title );
			b.title = fr.title;
			b.appendChild( doc.createElement( 'i' ) );
			b.addEventListener( 'click', () => {
				stop();
				goTo( i );
			} );
			li.appendChild( b );
			list.appendChild( li );
			return b;
		} );

		const label = doc.createElement( 'span' );
		label.className = 'hud-label';
		const hint = doc.createElement( 'span' );
		hint.className = 'hud-hint';
		hint.textContent = STRINGS.hint;

		// Opt out of the moving board: same content as a normal, scrollable page.
		const page = doc.createElement( 'button' );
		page.type = 'button';
		page.className = 'hud-page';
		page.textContent = STRINGS.page;
		page.title = STRINGS.pageLabel;
		page.setAttribute( 'aria-label', STRINGS.pageLabel );
		page.addEventListener( 'click', () => {
			const idx = currentFrame();
			setPrefersPage( true );
			switchMode( 'stack' );
			// Keep keyboard focus where the reader is: the way back sits in the first frame.
			const sw = doc.querySelector( '.view-switch button' );
			if ( idx === 0 && sw ) {
				sw.focus( { preventScroll: true } );
			} else {
				focusFrame( F[ idx ] );
			}
		} );

		hud.append( play, list, label, hint, page );
		doc.body.appendChild( hud );
		S.hud = { el: hud, play, segs, label, cur: -1, fills: [], hidden: false };
	}

	/**
	 * On the plain page (by choice), offer the way back to the whiteboard.
	 *
	 * @return {boolean} Whether the page changed.
	 */
	function syncViewSwitch( mode = S.mode ) {
		const show = mode === 'stack' && prefersPage() && boardAllowed();
		let sw = wrap.querySelector( '.view-switch' );
		if ( ! show ) {
			if ( sw ) {
				sw.remove();
				return true;
			}
			return false;
		}
		if ( sw ) {
			return false;
		}
		sw = doc.createElement( 'p' );
		sw.className = 'view-switch';
		const b = doc.createElement( 'button' );
		b.type = 'button';
		b.className = 'b-link';
		b.textContent = STRINGS.board;
		b.addEventListener( 'click', () => {
			const idx = currentFrame();
			setPrefersPage( false );
			switchMode( wantBoard() ? 'board' : 'stack' );
			// This button is gone now; give focus to the toggle that brings it back.
			const toggle = S.hud && S.hud.el.querySelector( '.hud-page' );
			if ( toggle ) {
				toggle.focus( { preventScroll: true } );
			} else {
				focusFrame( F[ idx ] );
			}
		} );
		sw.appendChild( b );
		const host = F[ 0 ].el.querySelector( '.hello-copy' ) || F[ 0 ].el;
		host.appendChild( sw );
		return true;
	}

	/** Move keyboard focus to a frame (its section is labelled by its heading) without scrolling. */
	function focusFrame( fr ) {
		if ( ! fr ) {
			return;
		}
		if ( ! fr.el.hasAttribute( 'tabindex' ) ) {
			fr.el.setAttribute( 'tabindex', '-1' );
		}
		fr.el.focus( { preventScroll: true } );
	}

	function removeHud() {
		if ( S.hud ) {
			S.hud.el.remove();
			S.hud = null;
		}
	}

	function updateHud( u ) {
		const H = S.hud;
		if ( ! H ) {
			return;
		}
		let cur = 0;
		F.forEach( ( fr, i ) => {
			const end = i < F.length - 1 ? fr.travelB : S.zoomB;
			const p = clamp( ( u - fr.drawA ) / ( end - fr.drawA ) );
			if ( H.fills[ i ] !== p ) {
				H.fills[ i ] = p;
				H.segs[ i ].style.setProperty( '--p', f3( p ) );
			}
			if ( i > 0 && u >= F[ i - 1 ].travelA + TRAVEL * 0.5 ) {
				cur = i;
			}
		} );
		const whole = u >= S.zoomA + ZOOM * 0.5;
		const key = whole ? -2 : cur;
		if ( H.cur !== key ) {
			H.cur = key;
			H.segs.forEach( ( b, i ) => ( i === cur && ! whole ? b.setAttribute( 'aria-current', 'step' ) : b.removeAttribute( 'aria-current' ) ) );
			H.label.textContent = whole ? STRINGS.whole : `${ format( STRINGS.count, cur + 1, F.length ) } · ${ F[ cur ].title }`;
		}
		// Hide as soon as the board starts scrolling away, so the bar never covers the footer.
		const visible = window.scrollY < yForU( S.totalU ) + 40;
		if ( H.hidden !== ! visible ) {
			H.hidden = ! visible;
			H.el.classList.toggle( 'is-hidden', H.hidden );
			// Out of sight, out of the Tab order.
			H.el.inert = H.hidden;
		}
	}

	let playY = 0;
	let lastTs = 0;
	let lastSetY = null;

	/** "Draw it for me" is a toggle: tell assistive tech whether the drawing is playing. */
	function syncPlayState() {
		wrap.querySelectorAll( '[data-board-play]' ).forEach( ( b ) => b.setAttribute( 'aria-pressed', S.playing ? 'true' : 'false' ) );
	}

	function play_() {
		if ( S.mode !== 'board' || S.playing ) {
			return;
		}
		if ( S.u >= S.zoomA + ZOOM * 0.5 ) {
			// Already looking at the whole picture: start over.
			window.scrollTo( 0, Math.round( S.scrollerTop ) );
			S.introP = 0;
			S.u = 0;
		}
		S.playing = true;
		playY = Math.max( window.scrollY, S.scrollerTop );
		lastTs = now();
		lastSetY = null;
		root.classList.add( 'board-playing' );
		syncPlayState();
		if ( S.hud ) {
			S.hud.play.innerHTML = ICON_PAUSE;
			S.hud.play.setAttribute( 'aria-label', STRINGS.pause );
		}
		requestAnimationFrame( playTick );
	}

	function stop() {
		if ( ! S.playing ) {
			return;
		}
		S.playing = false;
		root.classList.remove( 'board-playing' );
		syncPlayState();
		if ( S.hud ) {
			S.hud.play.innerHTML = ICON_PLAY;
			S.hud.play.setAttribute( 'aria-label', STRINGS.play );
		}
	}

	function playTick() {
		if ( ! S.playing || S.mode !== 'board' ) {
			return;
		}
		// Someone else moved the page (scrollbar drag, find-in-page, a key we didn't
		// catch): that's the reader taking over.
		if ( lastSetY != null && Math.abs( window.scrollY - lastSetY ) > 3 ) {
			stop();
			return;
		}
		const t = now();
		const dt = Math.min( 0.05, ( t - lastTs ) / 1000 );
		lastTs = t;
		const u = ( playY - S.scrollerTop ) / S.unitPx;
		const seg = segAt( u );
		let speed = 0.5;
		if ( seg.type === 'dwell' ) {
			const fr = F[ seg.i ];
			if ( seg.i === 0 && S.introP < 1 ) {
				S.introP = Math.min( 1, S.introP + dt / 2.8 );
				speed = 0;
			} else {
				speed = u < fr.drawB ? 0.34 : 0.24;
			}
		} else if ( seg.type === 'travel' ) {
			speed = 0.62;
		} else if ( seg.type === 'zoom' ) {
			speed = 0.42;
		}
		playY += speed * S.unitPx * dt;
		const maxY = yForU( S.zoomB + OVERVIEW_TAIL + 0.02 );
		const done = playY >= maxY;
		if ( done ) {
			playY = maxY;
		}
		window.scrollTo( 0, Math.round( playY ) );
		lastSetY = window.scrollY;
		if ( done ) {
			stop();
			return;
		}
		scheduleBoard();
		requestAnimationFrame( playTick );
	}

	/* ------------------------------------------------------------------ *
	 * Stack mode
	 * ------------------------------------------------------------------ */

	function playFrame( fr ) {
		if ( fr.played || fr.playing ) {
			return;
		}
		fr.playing = true;
		const start = now();
		const dur = clamp( fr.tl.total * 260, 1300, 3800 );
		const tick = () => {
			if ( S.mode !== 'stack' ) {
				fr.playing = false;
				return;
			}
			const p = clamp( ( now() - start ) / dur );
			fr.tl.set( p );
			showMarker( fr.tl.tip(), 0.62 );
			if ( p < 1 ) {
				requestAnimationFrame( tick );
			} else {
				fr.played = true;
				fr.playing = false;
				showMarker( null );
			}
		};
		requestAnimationFrame( tick );
	}

	function setupStack() {
		const instant = reduceMQ.matches;
		F.forEach( ( fr ) => {
			if ( instant || fr.played ) {
				fr.played = true;
				fr.tl.set( 1 );
			}
		} );
		if ( instant ) {
			return;
		}
		if ( ! S.introStarted && ! F[ 0 ].played ) {
			runIntro();
		} else if ( S.introP >= 1 ) {
			F[ 0 ].played = true;
			F[ 0 ].tl.set( 1 );
		}
		// Start drawing once a frame's top passes 80% of the viewport. No area threshold:
		// a frame taller than several viewports (zoomed in, short windows) must still draw.
		S.io = new IntersectionObserver(
			( entries ) => {
				for ( const entry of entries ) {
					if ( entry.isIntersecting ) {
						const fr = F.find( ( x ) => x.el === entry.target );
						if ( fr && fr.i > 0 ) {
							S.io.unobserve( fr.el );
							playFrame( fr );
						}
					}
				}
			},
			{ threshold: 0, rootMargin: '0px 0px -20% 0px' }
		);
		F.forEach( ( fr ) => fr.i > 0 && ! fr.played && S.io.observe( fr.el ) );
	}

	/* ------------------------------------------------------------------ *
	 * Mode switching
	 * ------------------------------------------------------------------ */

	const boardFits = () => window.innerWidth >= BOARD_MIN_W && window.innerHeight >= BOARD_MIN_H;
	const boardAllowed = () => ! reduceMQ.matches && boardFits();
	const wantBoard = () => boardAllowed() && ! prefersPage();

	function teardown() {
		stop();
		if ( S.io ) {
			S.io.disconnect();
			S.io = null;
		}
		showMarker( null );
		root.classList.remove( 'board-overview' );
		board.classList.remove( 'is-moving' );
		S.moving = false;
	}

	/**
	 * Finish any CSS transitions the layout switch just started (a reduced-motion
	 * "0.01ms" rule can make every property transition), so measurements see the
	 * final layout.
	 */
	function settleTransitions() {
		if ( typeof doc.getAnimations !== 'function' || typeof window.CSSTransition === 'undefined' ) {
			return;
		}
		doc.getAnimations().forEach( ( a ) => {
			if ( a instanceof window.CSSTransition ) {
				a.finish();
			}
		} );
	}

	function enterBoard( keepU ) {
		root.classList.add( 'board-on' );
		root.classList.remove( 'board-stack' );
		settleTransitions();
		S.mode = 'board';
		board.style.transform = '';
		layoutBoard();
		computeFits();
		applyCamera( S.fits[ 0 ] );
		F.forEach( buildFrame );
		measureContent();
		computeFits();
		buildBoardInk();
		buildSegments();
		layoutScroll();
		buildHud();
		syncPlayState();
		if ( keepU != null ) {
			window.scrollTo( 0, Math.round( yForU( keepU ) ) );
		}
		updateBoard();
		if ( S.introP < 1 ) {
			runIntro();
		}
	}

	function enterStack() {
		root.classList.add( 'board-stack' );
		root.classList.remove( 'board-on' );
		settleTransitions();
		S.mode = 'stack';
		removeHud();
		board.querySelectorAll( '.board-gen' ).forEach( ( n ) => n.remove() );
		board.style.transform = '';
		board.style.width = '';
		board.style.height = '';
		scroller.style.height = '';
		F.forEach( ( fr ) => {
			fr.el.style.left = '';
			fr.el.style.top = '';
			if ( S.introP >= 1 && fr.i === 0 ) {
				fr.played = true;
			}
		} );
		F.forEach( buildFrame );
		setupStack();
	}

	function setMode( mode, keepU ) {
		teardown();
		if ( 'scrollRestoration' in history ) {
			// The board restores its own position on reload; the plain page lets the browser do it.
			history.scrollRestoration = mode === 'board' ? 'manual' : 'auto';
		}
		// Before building: the switch line changes the hello frame's layout.
		syncViewSwitch( mode );
		if ( mode === 'board' ) {
			enterBoard( keepU );
		} else {
			enterStack();
		}
		S.lastW = window.innerWidth;
	}

	/** Which frame the reader is on right now, in either mode. */
	function currentFrame() {
		if ( S.mode === 'board' ) {
			if ( S.u >= S.zoomA ) {
				return F.length - 1;
			}
			let cur = 0;
			for ( let i = 1; i < F.length; i++ ) {
				if ( S.u >= F[ i - 1 ].travelA + TRAVEL * 0.5 ) {
					cur = i;
				}
			}
			return cur;
		}
		let cur = 0;
		F.forEach( ( fr, i ) => {
			if ( fr.el.getBoundingClientRect().top <= window.innerHeight * 0.3 ) {
				cur = i;
			}
		} );
		return cur;
	}

	/** Switch layouts but stay on the same frame (rotating a tablet, resizing, settings). */
	function switchMode( mode ) {
		const idx = currentFrame();
		if ( idx > 0 ) {
			S.introP = 1;
		}
		if ( mode === 'stack' ) {
			// Frames above the reader are already read: show them drawn.
			F.forEach( ( fr ) => {
				if ( fr.i < idx || ( fr.i === idx && fr.i > 0 ) ) {
					fr.played = true;
				}
			} );
		}
		setMode( mode );
		if ( idx === 0 ) {
			window.scrollTo( 0, 0 );
		} else if ( mode === 'board' ) {
			goTo( idx, false );
			updateBoard();
		} else {
			F[ idx ].el.scrollIntoView( { block: 'start' } );
		}
	}

	function onResize() {
		if ( S.printPrev ) {
			return; // Printing: afterprint restores the layout.
		}
		const mode = wantBoard() ? 'board' : 'stack';
		if ( mode !== S.mode ) {
			switchMode( mode );
			return;
		}
		if ( mode === 'board' ) {
			const u = S.u;
			computeFits();
			layoutScroll();
			window.scrollTo( 0, Math.round( yForU( u ) ) );
			if ( S.playing ) {
				playY = yForU( u );
				lastTs = now();
				lastSetY = null;
			}
			updateBoard();
		} else if ( syncViewSwitch( 'stack' ) || Math.abs( window.innerWidth - S.lastW ) > 24 ) {
			S.lastW = window.innerWidth;
			const states = F.map( ( fr ) => fr.played );
			if ( S.io ) {
				S.io.disconnect();
			}
			F.forEach( buildFrame );
			F.forEach( ( fr, i ) => ( fr.played = states[ i ] ) );
			setupStack();
		}
	}

	/* ------------------------------------------------------------------ *
	 * Events
	 * ------------------------------------------------------------------ */

	function bindEvents() {
		window.addEventListener(
			'scroll',
			() => {
				if ( S.mode === 'board' ) {
					scheduleBoard();
				}
			},
			{ passive: true }
		);

		let resizeT = 0;
		window.addEventListener( 'resize', () => {
			clearTimeout( resizeT );
			resizeT = setTimeout( onResize, 160 );
		} );
		if ( reduceMQ.addEventListener ) {
			reduceMQ.addEventListener( 'change', onResize );
		}

		// Anything that looks like the reader scrolling stops autoplay. Pressing (or
		// clicking) the play controls themselves doesn't.
		const CONTROLS = '.board-hud, [data-board-play], [data-board-replay]';
		const onControl = ( e ) => e.target instanceof Element && !! e.target.closest( CONTROLS );
		const NAV_KEYS = [ 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown', 'Home', 'End' ];
		const stopAll = () => S.playing && stop();
		window.addEventListener( 'wheel', stopAll, { passive: true } );
		const stopUnlessControl = ( e ) => {
			if ( ! onControl( e ) ) {
				stopAll();
			}
		};
		window.addEventListener( 'touchstart', stopUnlessControl, { passive: true } );
		window.addEventListener(
			'pointerdown',
			( e ) => {
				if ( ! onControl( e ) ) {
					stopAll();
				}
			},
			{ passive: true }
		);
		window.addEventListener( 'keydown', ( e ) => {
			if ( e.key === 'Tab' ) {
				return;
			}
			if ( e.key === 'Escape' || NAV_KEYS.includes( e.key ) ) {
				stopAll();
				return;
			}
			if ( [ 'Shift', 'Control', 'Alt', 'Meta' ].includes( e.key ) ) {
				return;
			}
			if ( ( e.key === 'Enter' || e.key === ' ' ) && onControl( e ) ) {
				return;
			}
			stopAll();
		} );

		wrap.querySelectorAll( '[data-board-play]' ).forEach( ( b ) =>
			b.addEventListener( 'click', ( e ) => {
				if ( e.detail > 1 ) {
					return; // Second click of a double-click.
				}
				if ( S.mode !== 'board' ) {
					F[ 1 ] && goTo( 1 );
				} else if ( S.playing ) {
					stop();
				} else {
					play_();
					// The camera is about to leave this button behind; the HUD's pause button stays put.
					if ( S.playing && S.hud && doc.activeElement === b ) {
						S.hud.play.focus( { preventScroll: true } );
					}
				}
			} )
		);
		wrap.querySelectorAll( '[data-board-replay]' ).forEach( ( b ) =>
			b.addEventListener( 'click', () => {
				if ( S.mode !== 'board' ) {
					window.scrollTo( { top: 0, behavior: 'smooth' } );
					return;
				}
				stop();
				window.scrollTo( 0, Math.round( S.scrollerTop ) );
				S.introP = 0;
				S.u = 0;
				updateBoard();
				play_();
			} )
		);

		// Keyboard focus inside the board: bring that frame into view.
		let lastFocus = null;
		doc.addEventListener( 'focusin', ( e ) => {
			// Focus left the board (HUD, header, footer): coming back to the same element is navigation.
			if ( ! ( e.target instanceof Node ) || ! board.contains( e.target ) ) {
				lastFocus = null;
			}
		} );
		board.addEventListener( 'focusin', ( e ) => {
			if ( S.mode !== 'board' ) {
				return;
			}
			stage.scrollTop = 0;
			stage.scrollLeft = 0;
			const target = e.target instanceof Element ? e.target : null;
			// The same element getting focus back (switching tabs or windows) isn't navigation.
			const same = target === lastFocus;
			lastFocus = target;
			if ( ! target || same ) {
				return;
			}
			syncFocusScale();
			if ( S.playing && ! target.closest( CONTROLS ) ) {
				stop();
			}
			const el = target.closest( '.frame' );
			const fr = el && F.find( ( x ) => x.el === el );
			if ( ! fr || ( S.playing && target.closest( CONTROLS ) ) ) {
				return;
			}
			if ( root.classList.contains( 'board-overview' ) || S.u < fr.drawB - 0.01 || S.u > fr.holdB + 0.01 ) {
				stop();
				goTo( fr.i, false );
				// Move the camera now so the browser sees the element on screen.
				updateBoard();
			}
		} );
		stage.addEventListener( 'scroll', () => {
			stage.scrollTop = 0;
			stage.scrollLeft = 0;
		} );

		// Zoomed all the way out: click a frame to fly back to it.
		board.addEventListener( 'click', ( e ) => {
			if ( S.mode !== 'board' || ! root.classList.contains( 'board-overview' ) ) {
				return;
			}
			const el = e.target instanceof Element ? e.target.closest( '.frame' ) : null;
			const fr = el && F.find( ( x ) => x.el === el );
			if ( fr ) {
				e.preventDefault();
				goTo( fr.i );
			}
		} );

		window.addEventListener( 'pagehide', () => {
			try {
				sessionStorage.setItem( 'board-u', JSON.stringify( { u: S.u, path: location.pathname } ) );
			} catch ( err ) {}
		} );

		// Print the plain page with everything drawn, then put the board back.
		window.addEventListener( 'beforeprint', () => {
			if ( S.printPrev ) {
				return;
			}
			S.printPrev = { mode: S.mode, idx: currentFrame(), y: window.scrollY };
			F.forEach( ( fr ) => ( fr.played = true ) );
			S.introP = 1;
			setMode( 'stack' );
			showMarker( null );
		} );
		window.addEventListener( 'afterprint', () => {
			if ( ! S.printPrev ) {
				return;
			}
			const prev = S.printPrev;
			S.printPrev = null;
			if ( prev.mode === 'board' && wantBoard() ) {
				setMode( 'board' );
				if ( prev.idx > 0 ) {
					goTo( prev.idx, false );
				} else {
					window.scrollTo( 0, 0 );
				}
				updateBoard();
			} else {
				window.scrollTo( 0, prev.y );
			}
		} );
	}

	/* ------------------------------------------------------------------ *
	 * Init
	 * ------------------------------------------------------------------ */

	function restoredU() {
		try {
			const nav = performance.getEntriesByType( 'navigation' )[ 0 ];
			if ( ! nav || ( nav.type !== 'back_forward' && nav.type !== 'reload' ) ) {
				return null;
			}
			const saved = JSON.parse( sessionStorage.getItem( 'board-u' ) || 'null' );
			return saved && saved.path === location.pathname && saved.u > 0.05 ? saved.u : null;
		} catch ( err ) {
			return null;
		}
	}

	let started = false;

	function start() {
		if ( started ) {
			return;
		}
		started = true;
		try {
			root.classList.add( 'board-js' );
			doc.body.appendChild( marker );
			wrap.querySelectorAll( '[data-write]' ).forEach( splitWords );

			const hashFrame = location.hash ? F.find( ( fr ) => `#${ fr.el.id }` === location.hash ) : null;
			const keepU = hashFrame ? null : restoredU();
			if ( keepU != null || hashFrame ) {
				S.introP = 1;
			}
			// Arrived after the head script fell back to the plain page and the reader
			// has scrolled into it: stay a plain page, drawn up to where they are.
			const lateReader = root.classList.contains( 'board-fallback' ) && window.scrollY > 100;
			root.classList.remove( 'board-fallback' );
			if ( lateReader ) {
				const idx = currentFrame();
				F.forEach( ( fr ) => ( fr.played = fr.i <= idx ) );
				S.introP = 1;
				setMode( 'stack' );
			} else {
				setMode( wantBoard() ? 'board' : 'stack', keepU );
			}
			if ( /[?&]board-debug\b/.test( location.search ) ) {
				window.boardDebug = { S, F, goTo, play: play_, stop };
			}
			if ( hashFrame ) {
				goTo( hashFrame.i, false );
			}
			bindEvents();
			root.classList.add( 'board-ready' );

			// Webfonts can shift text after the first build; redraw once they settle,
			// without losing the reader's place or an autoplay in progress.
			if ( doc.fonts && doc.fonts.status !== 'loaded' ) {
				doc.fonts.ready.then( () => {
					if ( S.printPrev ) {
						return;
					}
					const wasPlaying = S.playing;
					setMode( S.mode, S.mode === 'board' ? S.u : null );
					if ( wasPlaying ) {
						play_();
					}
				} );
			}
		} catch ( err ) {
			bail();
			if ( window.console ) {
				window.console.error( err ); // eslint-disable-line no-console
			}
		}
	}

	if ( doc.fonts && doc.fonts.ready ) {
		Promise.race( [ doc.fonts.ready, new Promise( ( r ) => setTimeout( r, 1800 ) ) ] ).then( start );
	} else {
		start();
	}
} )();
