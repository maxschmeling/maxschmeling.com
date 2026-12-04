<?php
/**
 * Front page: one big whiteboard.
 *
 * Every section below is a "frame" on the board. On wide screens assets/js/board.js
 * places the frames on a single canvas, draws them with marker strokes as you
 * scroll, and moves a camera from frame to frame. On small screens, with reduced
 * motion, or without JavaScript the same markup reads as a normal stacked page.
 *
 * Drawing hooks (all optional, read by board.js):
 * - data-title   Letter the element's text with marker strokes.
 *                data-lines="First|Second" forces the line breaks; data-weight
 *                sets the stroke width (default 12.5).
 * - data-write   Reveal the element's words as if being written.
 * - data-doodle  Fill the element with a named doodle (DOODLES in board.js).
 * - data-deco    Decorate the element: box, hatch, hatch-round, ring, circle,
 *                highlight, underline, dot, check. data-pad sets the space
 *                around it (px, default 10); data-fill the hatch colour.
 * - data-link    Draw an arrow between two elements in the same frame
 *                ("#from #to", each a CSS selector without spaces). data-gap
 *                (px from each end, default 14) and data-bend (curve, 0-1).
 * - data-pop     Pop the element in like a sticky note.
 * - data-ink     Marker colour: ink, blue, green, red, yellow, purple, gray.
 * - data-speed   Draw this element faster (>1) or slower (<1).
 *
 * Frames: data-x / data-y place a frame on the board (board px, each frame is
 * 1600x1000), data-chapter names it in the chapter bar.
 *
 * @package MaxSchmeling
 */

get_header();

$maxschmeling_about_page    = get_page_by_path( 'about' );
$maxschmeling_about_url     = $maxschmeling_about_page ? get_permalink( $maxschmeling_about_page ) : home_url( '/about/' );
$maxschmeling_projects_page = get_page_by_path( 'projects' );
$maxschmeling_projects_url  = $maxschmeling_projects_page ? get_permalink( $maxschmeling_projects_page ) : home_url( '/projects/' );
$maxschmeling_blog_url      = maxschmeling_blog_url();
$maxschmeling_projects      = maxschmeling_board_projects();
$maxschmeling_topics        = maxschmeling_board_topics();

$maxschmeling_strings = array(
	'play'      => __( 'Play the drawing', 'maxschmeling' ),
	'pause'     => __( 'Pause the drawing', 'maxschmeling' ),
	'hint'      => __( 'Esc to stop', 'maxschmeling' ),
	'nav'       => __( 'Whiteboard chapters', 'maxschmeling' ),
	'whole'     => __( 'The whole picture', 'maxschmeling' ),
	/* translators: 1: current chapter number, 2: number of chapters. */
	'count'     => __( '%1$s / %2$s', 'maxschmeling' ),
	'page'      => __( 'Plain page', 'maxschmeling' ),
	'pageLabel' => __( 'Read this as a plain page', 'maxschmeling' ),
	'board'     => __( 'Switch back to the whiteboard', 'maxschmeling' ),
);

$maxschmeling_latest = new WP_Query(
	array(
		'posts_per_page'      => 3,
		'post_status'         => 'publish',
		'ignore_sticky_posts' => true,
		'no_found_rows'       => true,
	)
);

$maxschmeling_note_tilts = array( '-2.5deg', '1.8deg', '-1deg' );
?>
<div class="board-wrap" data-board data-strings="<?php echo esc_attr( wp_json_encode( $maxschmeling_strings ) ); ?>">
	<div class="board-scroll">
		<div class="board-stage">
			<div class="board">

				<section class="frame frame-hello" id="hello" data-x="0" data-y="0" data-chapter="<?php esc_attr_e( 'Hello', 'maxschmeling' ); ?>" aria-labelledby="hello-title">
					<div class="hello-copy">
						<p class="b-kicker" data-write data-ink="green"><?php esc_html_e( 'Software · AI · Design · Hardware', 'maxschmeling' ); ?></p>
						<h1 class="b-title b-title-xl" id="hello-title" data-title data-ink="blue"><?php esc_html_e( 'Hi, I’m Max.', 'maxschmeling' ); ?></h1>
						<p class="hello-lede" data-write>
							<?php
							printf(
								/* translators: %s: the word "web.", circled on the whiteboard. */
								esc_html__( 'I build useful things for the %s', 'maxschmeling' ),
								'<span class="hello-web" data-deco="circle" data-ink="green" data-pad="8">' . esc_html__( 'web.', 'maxschmeling' ) . '</span>'
							);
							?>
						</p>
						<p class="hello-intro" data-write><?php esc_html_e( 'I’m a software developer and engineering lead in Kansas City. I write about building products, exploring new technology, and the ideas I pick up along the way.', 'maxschmeling' ); ?></p>
						<div class="hello-actions board-only">
							<button type="button" class="b-btn" data-board-play data-deco="box" data-ink="ink">
								<span data-write><span aria-hidden="true">▶</span> <?php esc_html_e( 'Draw it for me', 'maxschmeling' ); ?></span>
							</button>
							<span class="hello-or" data-write data-ink="gray"><?php esc_html_e( 'or just scroll', 'maxschmeling' ); ?> <span aria-hidden="true">↓</span></span>
						</div>
					</div>
					<div class="hello-art" id="hello-art" data-doodle="laptop" data-ink="ink" aria-hidden="true"></div>
					<p class="b-note hello-note" id="hello-note" data-write data-ink="red"><?php esc_html_e( 'my natural habitat', 'maxschmeling' ); ?></p>
					<i class="hello-link" data-link="#hello-note #hello-art>svg" data-ink="red" data-bend="0.35" data-gap="16" aria-hidden="true"></i>
					<div class="frame-next stack-only" data-doodle="down" data-ink="gray" aria-hidden="true"></div>
				</section>

				<section class="frame frame-work" id="work" data-x="2150" data-y="320" data-chapter="<?php esc_attr_e( 'The day job', 'maxschmeling' ); ?>" aria-labelledby="work-title">
					<h2 class="b-title" id="work-title" data-title data-ink="green"><?php esc_html_e( 'The day job', 'maxschmeling' ); ?></h2>
					<p class="work-lede" data-write><?php esc_html_e( 'I lead a software team at Automattic and spend much of my time around WordPress, publishing workflows, real-time collaboration, and tools for people who make things on the web.', 'maxschmeling' ); ?></p>

					<div class="flow">
						<p class="flow-box" id="flow-a" data-deco="box" data-ink="ink"><span class="flow-label" data-title data-ink="ink"><?php esc_html_e( 'Automattic', 'maxschmeling' ); ?></span></p>
						<p class="flow-tag" data-write data-ink="gray"><?php esc_html_e( 'leading a team', 'maxschmeling' ); ?></p>
						<i class="flow-link" data-link="#flow-a #flow-b" data-ink="ink" aria-hidden="true"></i>
						<p class="flow-box" id="flow-b" data-deco="box" data-ink="blue"><span class="flow-label" data-title data-ink="blue"><?php esc_html_e( 'WordPress', 'maxschmeling' ); ?></span></p>
						<p class="flow-tag" data-write data-ink="gray"><?php esc_html_e( 'building tools', 'maxschmeling' ); ?></p>
						<i class="flow-link" data-link="#flow-b #flow-c" data-ink="ink" aria-hidden="true"></i>
						<p class="flow-box flow-box-wide" id="flow-c" data-deco="box" data-ink="red"><span class="flow-label" data-title data-ink="red" data-lines="<?php /* translators: Lettered label on the whiteboard; "|" marks where it breaks onto a second line. */ esc_attr_e( 'Real-time|collaboration', 'maxschmeling' ); ?>"><?php esc_html_e( 'Real-time collaboration', 'maxschmeling' ); ?></span></p>
					</div>

					<ul class="work-list">
						<li data-deco="dot" data-ink="green"><span data-write><?php esc_html_e( 'Leading a software team', 'maxschmeling' ); ?></span></li>
						<li data-deco="dot" data-ink="blue"><span data-write><?php esc_html_e( 'Publishing workflows & real-time collaboration', 'maxschmeling' ); ?></span></li>
						<li data-deco="dot" data-ink="red"><span data-write><?php esc_html_e( 'Tools for people who make things on the web', 'maxschmeling' ); ?></span></li>
					</ul>

					<p class="work-callout" data-deco="box" data-ink="red" data-pad="16"><span data-write><?php esc_html_e( 'My favorite spot: where solid engineering, thoughtful design, and real human needs meet.', 'maxschmeling' ); ?></span></p>
					<div class="work-art" data-doodle="collab" data-ink="ink" aria-hidden="true"></div>
					<div class="frame-next stack-only" data-doodle="down" data-ink="gray" aria-hidden="true"></div>
				</section>

				<section class="frame frame-projects" id="projects" data-x="4300" data-y="-80" data-chapter="<?php esc_attr_e( 'Always building', 'maxschmeling' ); ?>" aria-labelledby="projects-title">
					<h2 class="b-title" id="projects-title" data-title data-ink="red"><?php esc_html_e( 'Always building', 'maxschmeling' ); ?></h2>
					<p class="projects-lede" data-write><?php esc_html_e( 'Side projects are how I explore. Some turn into products; others are a good excuse to learn a new system.', 'maxschmeling' ); ?></p>
					<ul class="project-grid">
						<?php foreach ( $maxschmeling_projects as $maxschmeling_project ) : ?>
							<li class="project" data-deco="box" data-ink="<?php echo esc_attr( $maxschmeling_project['ink'] ); ?>" data-pad="0">
								<a class="project-link" href="<?php echo esc_url( $maxschmeling_project['url'] ); ?>">
									<span class="project-icon" data-doodle="<?php echo esc_attr( $maxschmeling_project['doodle'] ); ?>" aria-hidden="true"></span>
									<span class="project-text">
										<span class="project-name" data-write><?php echo esc_html( $maxschmeling_project['name'] ); ?></span>
										<span class="project-status" data-deco="highlight" data-write><?php echo esc_html( $maxschmeling_project['status'] ); ?></span>
										<span class="project-desc" data-write><?php echo esc_html( $maxschmeling_project['description'] ); ?></span>
									</span>
								</a>
							</li>
						<?php endforeach; ?>
						<li class="project project-games" data-deco="box" data-ink="purple" data-pad="0">
							<span class="project-icon" data-doodle="dice" aria-hidden="true"></span>
							<span class="project-text">
								<span class="project-name" data-write><?php esc_html_e( 'Game night', 'maxschmeling' ); ?></span>
								<span class="project-desc">
									<a href="https://github.com/maxschmeling/flip7-scoring" data-write><?php esc_html_e( 'Flip 7 Scorer', 'maxschmeling' ); ?></a>
									<span aria-hidden="true">·</span>
									<a href="https://github.com/maxschmeling/cartographers-game" data-write><?php esc_html_e( 'Cartographers map', 'maxschmeling' ); ?></a>
								</span>
							</span>
						</li>
					</ul>
					<p class="projects-more"><a href="<?php echo esc_url( $maxschmeling_projects_url ); ?>" data-write data-deco="underline" data-ink="red"><?php esc_html_e( 'See every project', 'maxschmeling' ); ?> <span aria-hidden="true">→</span></a></p>
					<div class="frame-next stack-only" data-doodle="down" data-ink="gray" aria-hidden="true"></div>
				</section>

				<section class="frame frame-thinking" id="thinking" data-x="6450" data-y="260" data-chapter="<?php esc_attr_e( 'Things I think about', 'maxschmeling' ); ?>" aria-labelledby="thinking-title">
					<h2 class="b-title" id="thinking-title" data-title data-ink="blue"><?php esc_html_e( 'Things I think about', 'maxschmeling' ); ?></h2>
					<div class="mind">
						<div class="mind-center" id="mind-center" data-deco="hatch-round" data-ink="yellow" data-pad="22">
							<span class="mind-bulb" data-doodle="bulb" data-ink="ink" aria-hidden="true"></span>
							<span class="mind-center-label" data-title data-ink="ink"><?php esc_html_e( 'Curiosity', 'maxschmeling' ); ?></span>
						</div>
						<?php foreach ( $maxschmeling_topics as $maxschmeling_slug => $maxschmeling_topic ) : ?>
							<i class="mind-link" data-link="#mind-center #mind-<?php echo esc_attr( $maxschmeling_slug ); ?>" data-ink="gray" data-gap="18" aria-hidden="true"></i>
							<div class="mind-node mind-<?php echo esc_attr( $maxschmeling_slug ); ?>" id="mind-<?php echo esc_attr( $maxschmeling_slug ); ?>">
								<span class="mind-icon" data-doodle="<?php echo esc_attr( $maxschmeling_topic['doodle'] ); ?>" data-ink="<?php echo esc_attr( $maxschmeling_topic['ink'] ); ?>" aria-hidden="true"></span>
								<div class="mind-text">
									<h3 class="mind-label" data-title data-ink="<?php echo esc_attr( $maxschmeling_topic['ink'] ); ?>"><?php echo esc_html( $maxschmeling_topic['label'] ); ?></h3>
									<p class="mind-note" data-write><?php echo esc_html( $maxschmeling_topic['note'] ); ?></p>
								</div>
							</div>
						<?php endforeach; ?>
					</div>
					<p class="mind-lately" data-deco="box" data-ink="red" data-pad="14"><span data-write><?php esc_html_e( 'Lately: AI, connected hardware, developer tools, and the new kinds of interfaces they make possible.', 'maxschmeling' ); ?></span></p>
					<div class="frame-next stack-only" data-doodle="down" data-ink="gray" aria-hidden="true"></div>
				</section>

				<section class="frame frame-writing" id="writing" data-x="6450" data-y="2060" data-chapter="<?php esc_attr_e( 'Latest writing', 'maxschmeling' ); ?>" aria-labelledby="writing-title">
					<p class="b-kicker" data-write data-ink="red"><?php esc_html_e( 'Notes from the workbench', 'maxschmeling' ); ?></p>
					<h2 class="b-title" id="writing-title" data-title data-ink="ink"><?php esc_html_e( 'Latest writing', 'maxschmeling' ); ?></h2>
					<ul class="notes">
						<?php if ( $maxschmeling_latest->have_posts() ) : ?>
							<?php
							$maxschmeling_note = 0;
							while ( $maxschmeling_latest->have_posts() ) :
								$maxschmeling_latest->the_post();
								?>
								<li class="sticky-note sticky-note-<?php echo esc_attr( (string) ( $maxschmeling_note % 3 ) ); ?>" data-pop style="--rot: <?php echo esc_attr( $maxschmeling_note_tilts[ $maxschmeling_note % 3 ] ); ?>">
									<a href="<?php the_permalink(); ?>">
										<time datetime="<?php echo esc_attr( get_the_date( 'c' ) ); ?>"><?php echo esc_html( get_the_date() ); ?></time>
										<span class="sticky-title"><?php the_title(); ?></span>
										<span class="sticky-more" aria-hidden="true"><?php esc_html_e( 'Read it →', 'maxschmeling' ); ?></span>
									</a>
								</li>
								<?php
								++$maxschmeling_note;
							endwhile;
							wp_reset_postdata();
							?>
						<?php else : ?>
							<li class="sticky-note sticky-note-0" data-pop style="--rot: -2deg">
								<span class="sticky-title"><?php esc_html_e( 'Nothing here yet. Check back soon.', 'maxschmeling' ); ?></span>
							</li>
						<?php endif; ?>
					</ul>
					<p class="writing-more"><a href="<?php echo esc_url( $maxschmeling_blog_url ); ?>" data-write data-deco="underline" data-ink="blue"><?php esc_html_e( 'All posts', 'maxschmeling' ); ?> <span aria-hidden="true">→</span></a></p>
					<p class="b-note writing-note" data-write data-ink="gray"><?php esc_html_e( 'Technical decisions, experiments, talks, unfinished ideas, and the occasional strong opinion earned the hard way.', 'maxschmeling' ); ?></p>
					<div class="frame-next stack-only" data-doodle="down" data-ink="gray" aria-hidden="true"></div>
				</section>

				<section class="frame frame-life" id="life" data-x="4300" data-y="2240" data-chapter="<?php esc_attr_e( 'Away from the keyboard', 'maxschmeling' ); ?>" aria-labelledby="life-title">
					<h2 class="b-title" id="life-title" data-title data-ink="purple"><?php esc_html_e( 'Away from the keyboard', 'maxschmeling' ); ?></h2>
					<p class="life-copy" data-write><?php esc_html_e( 'Home is Kansas City, with my wife and our three kids. Life outside work means a lot of youth sports, travel planning, family logistics, and tinkering with whatever piece of tech has caught my attention that week.', 'maxschmeling' ); ?></p>
					<ul class="life-grid">
						<li class="life-item life-family">
							<span class="life-art" data-doodle="family" aria-hidden="true"></span>
							<span class="life-cap" data-write data-ink="blue"><?php esc_html_e( 'the crew (party of five)', 'maxschmeling' ); ?></span>
						</li>
						<li class="life-item">
							<span class="life-art" data-doodle="ball" data-ink="ink" aria-hidden="true"></span>
							<span class="life-cap" data-write data-ink="red"><?php esc_html_e( 'youth sports (lots)', 'maxschmeling' ); ?></span>
						</li>
						<li class="life-item">
							<span class="life-art" data-doodle="plane" data-ink="ink" aria-hidden="true"></span>
							<span class="life-cap" data-write data-ink="green"><?php esc_html_e( 'travel planning', 'maxschmeling' ); ?></span>
						</li>
						<li class="life-item">
							<span class="life-art" data-doodle="gear" data-ink="ink" aria-hidden="true"></span>
							<span class="life-cap" data-write data-ink="purple"><?php esc_html_e( 'tinkering', 'maxschmeling' ); ?></span>
						</li>
						<li class="life-item">
							<span class="life-art" data-doodle="kc" data-ink="red" aria-hidden="true"></span>
							<span class="life-cap" data-write data-ink="red"><?php esc_html_e( 'home sweet KC', 'maxschmeling' ); ?></span>
						</li>
					</ul>
					<div class="frame-next stack-only" data-doodle="down" data-ink="gray" aria-hidden="true"></div>
				</section>

				<section class="frame frame-hi" id="say-hi" data-x="2150" data-y="2000" data-chapter="<?php esc_attr_e( 'Say hi', 'maxschmeling' ); ?>" aria-labelledby="hi-title">
					<h2 class="b-title" id="hi-title" data-title data-ink="green"><?php esc_html_e( 'Thanks for stopping by', 'maxschmeling' ); ?></h2>
					<p class="hi-copy" data-write><?php esc_html_e( 'Want the longer version? Pick a door.', 'maxschmeling' ); ?></p>
					<ul class="hi-links">
						<li><a class="b-btn" href="<?php echo esc_url( $maxschmeling_blog_url ); ?>" data-deco="box" data-ink="blue"><span data-write><?php esc_html_e( 'Read the blog', 'maxschmeling' ); ?> <span aria-hidden="true">→</span></span></a></li>
						<li><a class="b-btn" href="<?php echo esc_url( $maxschmeling_projects_url ); ?>" data-deco="box" data-ink="red"><span data-write><?php esc_html_e( 'See my projects', 'maxschmeling' ); ?> <span aria-hidden="true">→</span></span></a></li>
						<li><a class="b-btn" href="<?php echo esc_url( $maxschmeling_about_url ); ?>" data-deco="box" data-ink="green"><span data-write><?php esc_html_e( 'More about me', 'maxschmeling' ); ?> <span aria-hidden="true">→</span></span></a></li>
						<li><a class="b-btn" href="https://github.com/maxschmeling" data-deco="box" data-ink="ink"><span data-write><?php esc_html_e( 'GitHub', 'maxschmeling' ); ?> <span aria-hidden="true">↗</span></span></a></li>
					</ul>
					<div class="hi-art" data-doodle="bubble" data-ink="ink" aria-hidden="true"></div>
					<p class="hi-replay board-only">
						<button type="button" class="b-link" data-board-replay><span data-write data-ink="blue"><span aria-hidden="true">↺</span> <?php esc_html_e( 'Draw it all again', 'maxschmeling' ); ?></span></button>
						<span class="hi-or" data-write data-ink="gray"><?php esc_html_e( 'or keep scrolling for the whole picture', 'maxschmeling' ); ?> <span aria-hidden="true">↓</span></span>
					</p>
				</section>

			</div>
		</div>
	</div>
</div>

<?php if ( is_page() && have_posts() ) : // Only a static Home page has content of its own. ?>
	<?php
	while ( have_posts() ) :
		the_post();
		?>
		<?php if ( trim( get_the_content() ) ) : ?>
			<div class="site-shell">
				<section class="section entry-content" aria-label="<?php esc_attr_e( 'More about Max', 'maxschmeling' ); ?>">
					<?php the_content(); ?>
				</section>
			</div>
		<?php endif; ?>
	<?php endwhile; ?>
<?php endif; ?>
<?php
get_footer();
