<?php
/**
 * Theme setup and helpers.
 *
 * @package MaxSchmeling
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Configure theme features.
 */
function maxschmeling_setup(): void {
	load_theme_textdomain( 'maxschmeling', get_template_directory() . '/languages' );

	add_theme_support( 'automatic-feed-links' );
	add_theme_support( 'title-tag' );
	add_theme_support( 'post-thumbnails' );
	add_theme_support( 'responsive-embeds' );
	add_theme_support( 'align-wide' );
	add_theme_support( 'editor-styles' );
	add_editor_style( 'style.css' );
	add_theme_support(
		'html5',
		array(
			'comment-form',
			'comment-list',
			'gallery',
			'caption',
			'style',
			'script',
			'search-form',
		)
	);
	add_theme_support(
		'custom-logo',
		array(
			'height'      => 80,
			'width'       => 320,
			'flex-height' => true,
			'flex-width'  => true,
		)
	);

	register_nav_menus(
		array(
			'primary' => __( 'Primary menu', 'maxschmeling' ),
			'footer'  => __( 'Footer menu', 'maxschmeling' ),
		)
	);
}
add_action( 'after_setup_theme', 'maxschmeling_setup' );

/**
 * Load public assets.
 */
function maxschmeling_assets(): void {
	$theme = wp_get_theme();

	wp_enqueue_style( 'maxschmeling-style', get_stylesheet_uri(), array(), $theme->get( 'Version' ) );
	wp_enqueue_script(
		'maxschmeling-navigation',
		get_template_directory_uri() . '/assets/js/navigation.js',
		array(),
		$theme->get( 'Version' ),
		true
	);
}
add_action( 'wp_enqueue_scripts', 'maxschmeling_assets' );

/**
 * Provide a branded favicon until a Site Icon is set in WordPress.
 *
 * WordPress takes over automatically as soon as an icon is configured in
 * Settings > General, so this never overrides an administrator's choice.
 */
function maxschmeling_fallback_site_icon(): void {
	if ( has_site_icon() ) {
		return;
	}

	$images_url = get_template_directory_uri() . '/assets/images/';
	?>
	<link rel="icon" href="<?php echo esc_url( $images_url . 'site-icon.svg' ); ?>" type="image/svg+xml">
	<link rel="icon" href="<?php echo esc_url( $images_url . 'site-icon-32.png' ); ?>" sizes="32x32">
	<link rel="icon" href="<?php echo esc_url( $images_url . 'site-icon-192.png' ); ?>" sizes="192x192">
	<link rel="apple-touch-icon" href="<?php echo esc_url( $images_url . 'site-icon-180.png' ); ?>">
	<meta name="msapplication-TileImage" content="<?php echo esc_url( $images_url . 'site-icon-512.png' ); ?>">
	<?php
}
add_action( 'wp_head', 'maxschmeling_fallback_site_icon', 99 );
add_action( 'admin_head', 'maxschmeling_fallback_site_icon', 99 );
add_action( 'login_head', 'maxschmeling_fallback_site_icon', 99 );

/**
 * Use a compact excerpt on cards.
 *
 * @param int $length Default excerpt length.
 */
function maxschmeling_excerpt_length( int $length ): int {
	if ( is_admin() ) {
		return $length;
	}

	return 24;
}
add_filter( 'excerpt_length', 'maxschmeling_excerpt_length' );

/**
 * Replace the default excerpt suffix.
 */
function maxschmeling_excerpt_more(): string {
	return '&hellip;';
}
add_filter( 'excerpt_more', 'maxschmeling_excerpt_more' );

/**
 * Remove redundant labels such as "Category:" from archive titles.
 *
 * @param string $title Generated archive title.
 */
function maxschmeling_archive_title( string $title ): string {
	if ( is_category() ) {
		return single_cat_title( '', false );
	}

	if ( is_tag() ) {
		return single_tag_title( '', false );
	}

	if ( is_author() ) {
		return get_the_author();
	}

	return $title;
}
add_filter( 'get_the_archive_title', 'maxschmeling_archive_title' );

/**
 * Get the URL for the posts index.
 */
function maxschmeling_blog_url(): string {
	$page_for_posts = (int) get_option( 'page_for_posts' );

	if ( $page_for_posts ) {
		$permalink = get_permalink( $page_for_posts );

		if ( $permalink ) {
			return $permalink;
		}
	}

	return home_url( '/blog/' );
}

/**
 * Print a compact post byline.
 */
function maxschmeling_post_meta(): void {
	printf(
		'<span>%1$s</span><span aria-hidden="true"> · </span><span>%2$s</span>',
		esc_html( get_the_date() ),
		esc_html(
			sprintf(
				/* translators: %s: estimated reading time. */
				__( '%s min read', 'maxschmeling' ),
				maxschmeling_reading_time()
			)
		)
	);
}

/**
 * Estimate reading time for the current post.
 */
function maxschmeling_reading_time(): int {
	$content    = wp_strip_all_tags( (string) get_post_field( 'post_content', get_the_ID() ) );
	$word_count = str_word_count( $content );

	return max( 1, (int) ceil( $word_count / 220 ) );
}

/**
 * Fallback navigation when no menu has been assigned.
 */
function maxschmeling_menu_fallback(): void {
	?>
	<ul>
		<li><a href="<?php echo esc_url( maxschmeling_blog_url() ); ?>"><?php esc_html_e( 'Blog', 'maxschmeling' ); ?></a></li>
		<?php if ( get_page_by_path( 'projects' ) ) : ?>
			<li><a href="<?php echo esc_url( home_url( '/projects/' ) ); ?>"><?php esc_html_e( 'Projects', 'maxschmeling' ); ?></a></li>
		<?php endif; ?>
		<?php if ( get_page_by_path( 'about' ) ) : ?>
			<li><a href="<?php echo esc_url( home_url( '/about/' ) ); ?>"><?php esc_html_e( 'About', 'maxschmeling' ); ?></a></li>
		<?php endif; ?>
	</ul>
	<?php
}

/**
 * Side projects shown on the front page whiteboard.
 *
 * Each project has a `name` and `url` (required), and optionally a `status`, a
 * `description`, a `doodle` (a name from DOODLES in assets/js/board.js) and an
 * `ink` colour (ink, blue, green, red, yellow, purple, gray). Filter with
 * `maxschmeling_board_projects`.
 *
 * @return array<int, array<string, string>>
 */
function maxschmeling_board_projects(): array {
	$projects = array(
		array(
			'name'        => 'RosterManager',
			'url'         => 'https://rostermanager.app/',
			'status'      => __( 'Active development', 'maxschmeling' ),
			'description' => __( 'Teams, tryouts, schedules, and rosters for youth sports clubs.', 'maxschmeling' ),
			'doodle'      => 'clipboard',
			'ink'         => 'blue',
		),
		array(
			'name'        => 'EasyTrack HQ',
			'url'         => 'https://easytrackhq.com/',
			'status'      => __( 'Active development', 'maxschmeling' ),
			'description' => __( 'A calm, email-first shared inbox for small support teams.', 'maxschmeling' ),
			'doodle'      => 'inbox',
			'ink'         => 'green',
		),
		array(
			'name'        => 'GradeWatch',
			'url'         => 'https://grade.watch/',
			'status'      => __( 'Live', 'maxschmeling' ),
			'description' => __( 'Grade alerts for parents, only when something actually changes.', 'maxschmeling' ),
			'doodle'      => 'grades',
			'ink'         => 'red',
		),
		array(
			'name'        => 'BlendedCal',
			'url'         => 'https://blendedcal.com/',
			'status'      => __( 'Live', 'maxschmeling' ),
			'description' => __( 'One clean shared calendar for blended families.', 'maxschmeling' ),
			'doodle'      => 'calendar',
			'ink'         => 'purple',
		),
		array(
			'name'        => __( 'Baseball Game Tracker', 'maxschmeling' ),
			'url'         => 'https://github.com/maxschmeling/baseball-game-tracker',
			'status'      => __( 'Experiment', 'maxschmeling' ),
			'description' => __( 'Log the game by voice and keep your eyes on the field.', 'maxschmeling' ),
			'doodle'      => 'baseball',
			'ink'         => 'ink',
		),
	);

	$projects = (array) apply_filters( 'maxschmeling_board_projects', $projects );
	$clean    = array();

	foreach ( $projects as $project ) {
		$project = wp_parse_args(
			(array) $project,
			array(
				'name'        => '',
				'url'         => '',
				'status'      => '',
				'description' => '',
				'doodle'      => '',
				'ink'         => 'ink',
			)
		);
		if ( '' === (string) $project['name'] || '' === (string) $project['url'] ) {
			continue;
		}
		$clean[] = $project;
	}

	return $clean;
}

/**
 * Topics on the front page mind map. Filter with `maxschmeling_board_topics`.
 *
 * Keyed by slug; each topic has a `label`, a `note`, a `doodle` and an `ink`.
 * The board layout places the six default slugs (software, ai, design, hardware,
 * wordpress, life) around the centre, so replace topics rather than adding more.
 *
 * @return array<string, array<string, string>>
 */
function maxschmeling_board_topics(): array {
	$topics = array(
		'software'  => array(
			'label'  => __( 'Software', 'maxschmeling' ),
			'note'   => __( 'useful, human tools', 'maxschmeling' ),
			'doodle' => 'code',
			'ink'    => 'blue',
		),
		'ai'        => array(
			'label'  => __( 'AI', 'maxschmeling' ),
			'note'   => __( 'new kinds of interfaces', 'maxschmeling' ),
			'doodle' => 'sparkles',
			'ink'    => 'purple',
		),
		'design'    => array(
			'label'  => __( 'Design', 'maxschmeling' ),
			'note'   => __( 'thoughtful by default', 'maxschmeling' ),
			'doodle' => 'pencil',
			'ink'    => 'red',
		),
		'hardware'  => array(
			'label'  => __( 'Hardware', 'maxschmeling' ),
			'note'   => __( 'connected things', 'maxschmeling' ),
			'doodle' => 'chip',
			'ink'    => 'green',
		),
		'wordpress' => array(
			'label'  => __( 'WordPress', 'maxschmeling' ),
			'note'   => __( 'publishing on the open web', 'maxschmeling' ),
			'doodle' => 'wp',
			'ink'    => 'blue',
		),
		'life'      => array(
			'label'  => __( 'Life', 'maxschmeling' ),
			'note'   => __( 'family, sports, travel', 'maxschmeling' ),
			'doodle' => 'heart',
			'ink'    => 'red',
		),
	);

	$topics = (array) apply_filters( 'maxschmeling_board_topics', $topics );
	$clean  = array();

	foreach ( $topics as $slug => $topic ) {
		// The slug becomes an id and a selector in the template, so keep it simple.
		$slug  = sanitize_html_class( (string) $slug );
		$topic = wp_parse_args(
			(array) $topic,
			array(
				'label'  => '',
				'note'   => '',
				'doodle' => '',
				'ink'    => 'ink',
			)
		);
		if ( '' === $slug || '' === (string) $topic['label'] ) {
			continue;
		}
		$clean[ $slug ] = $topic;
	}

	return $clean;
}

/**
 * Version a theme asset by its modification time so deploys bust caches.
 *
 * @param string $relative_path Path inside the theme directory.
 */
function maxschmeling_asset_version( string $relative_path ): string {
	$file = get_template_directory() . '/' . ltrim( $relative_path, '/' );

	return file_exists( $file ) ? (string) filemtime( $file ) : (string) wp_get_theme()->get( 'Version' );
}

/**
 * Load the whiteboard styles (with their self-hosted fonts) and script on the front page only.
 */
function maxschmeling_board_assets(): void {
	if ( ! is_front_page() ) {
		return;
	}

	wp_enqueue_style(
		'maxschmeling-board',
		get_template_directory_uri() . '/assets/css/board.css',
		array( 'maxschmeling-style' ),
		maxschmeling_asset_version( 'assets/css/board.css' )
	);
	wp_enqueue_script(
		'maxschmeling-board',
		get_template_directory_uri() . '/assets/js/board.js',
		array(),
		maxschmeling_asset_version( 'assets/js/board.js' ),
		array(
			'in_footer' => true,
			'strategy'  => 'defer',
		)
	);
}
add_action( 'wp_enqueue_scripts', 'maxschmeling_board_assets' );

/**
 * Preload the whiteboard fonts on the front page, so lettering and measurements
 * use the right font from the first build.
 *
 * @param array<int, array<string, string>> $resources Resources to preload.
 * @return array<int, array<string, string>>
 */
function maxschmeling_board_preload_fonts( array $resources ): array {
	if ( ! is_front_page() ) {
		return $resources;
	}

	foreach ( array( 'patrick-hand-latin.woff2', 'permanent-marker-latin.woff2' ) as $font ) {
		$resources[] = array(
			'href'        => get_template_directory_uri() . '/assets/fonts/' . $font,
			'as'          => 'font',
			'type'        => 'font/woff2',
			'crossorigin' => 'anonymous',
		);
	}

	return $resources;
}
add_filter( 'wp_preload_resources', 'maxschmeling_board_preload_fonts' );

/**
 * Pick the whiteboard layout before first paint so the page doesn't jump.
 *
 * Mirrors wantBoard() in assets/js/board.js: the moving board needs a window of at
 * least 900x640, motion allowed, and no "plain page" preference. If board.js never
 * arrives or fails to parse (it adds `board-boot` when it runs), fall back to the
 * plain stacked page at DOMContentLoaded, or after 8 seconds if loading stalls. A
 * late board.js still takes over: it re-adds `board-js` and picks its own mode.
 */
function maxschmeling_board_head_script(): void {
	if ( ! is_front_page() ) {
		return;
	}

	$script = <<<'JS'
(function (d, w) {
	var c = d.documentElement.classList, p = false;
	var m = w.matchMedia && w.matchMedia('(prefers-reduced-motion: reduce)').matches;
	try { p = w.localStorage.getItem('maxschmeling-board-view') === 'page'; } catch (e) {}
	c.add('board-js');
	c.add(!m && !p && w.innerWidth >= 900 && w.innerHeight >= 640 ? 'board-on' : 'board-stack');
	function plain() {
		if (!c.contains('board-boot')) {
			c.remove('board-js', 'board-on');
			c.add('board-stack', 'board-fallback');
		}
	}
	d.addEventListener('DOMContentLoaded', plain);
	w.setTimeout(plain, 8000);
})(document, window);
JS;

	wp_print_inline_script_tag( $script );
}
add_action( 'wp_head', 'maxschmeling_board_head_script', 1 );

/**
 * Mark the whiteboard front page on <body>.
 *
 * @param string[] $classes Body classes.
 * @return string[]
 */
function maxschmeling_board_body_class( array $classes ): array {
	if ( is_front_page() ) {
		$classes[] = 'home-board';
	}

	return $classes;
}
add_filter( 'body_class', 'maxschmeling_board_body_class' );
