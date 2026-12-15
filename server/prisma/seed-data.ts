// Demo content for the seed script. Every article is original sample writing.

export const categories = [
  { name: 'Engineering', description: 'Building software that lasts.', color: '#2563eb' },
  { name: 'Design', description: 'Interfaces, typography and craft.', color: '#db2777' },
  { name: 'AI & Data', description: 'Machine learning in practice.', color: '#7c3aed' },
  { name: 'Productivity', description: 'Working better, not longer.', color: '#059669' },
  { name: 'Career', description: 'Growing as a builder.', color: '#d97706' },
  { name: 'Culture', description: 'Ideas, essays and the internet.', color: '#dc2626' },
];

interface SeedArticle {
  title: string;
  category: string;
  tags: string[];
  author: 'maya' | 'arjun' | 'lena' | 'editor';
  excerpt: string;
  cover: string;
  featured?: boolean;
  status?: 'PUBLISHED' | 'DRAFT' | 'PENDING_REVIEW' | 'SCHEDULED' | 'REJECTED';
  daysAgo: number;
  body: string;
}

const p = (...paras: string[]) => paras.map((t) => (t.startsWith('<') ? t : `<p>${t}</p>`)).join('');
const img = (seed: string) => `https://picsum.photos/seed/${seed}/1600/900`;

export const articles: SeedArticle[] = [
  {
    title: 'The Quiet Power of Boring Technology',
    category: 'Engineering', tags: ['architecture', 'postgres', 'reliability'], author: 'arjun', featured: true, daysAgo: 2,
    cover: img('boring-tech'),
    excerpt: 'Why the most reliable systems are built on tools nobody gets excited about anymore — and how to spend your innovation budget wisely.',
    body: p(
      'Every team has a limited budget for novelty. Each new database, queue or framework you adopt spends some of it: on learning curves, on unknown failure modes, on the 3 a.m. page that nobody knows how to answer.',
      '<h2>Spend novelty where it differentiates</h2>',
      'If your product is a blogging platform, your competitive edge is the writing experience — not your choice of message broker. Pick PostgreSQL, pick a well-worn web framework, and put the saved energy into the editor your writers touch every day.',
      '<blockquote><p>The best tool is the one whose failure modes you already understand.</p></blockquote>',
      'Boring does not mean old. It means <strong>well understood</strong>: documented edge cases, mature tooling, and colleagues who have already been burned so you don\'t have to be.',
      '<h2>A simple checklist</h2>',
      '<ul><li><p>Can two people on the team debug it in production?</p></li><li><p>Is there a managed offering if you outgrow self-hosting?</p></li><li><p>Will it still be maintained in five years?</p></li></ul>',
      'When the answer to all three is yes, you have found something pleasantly boring. Use it, and go build the interesting part.',
    ),
  },
  {
    title: 'Designing Reading Experiences People Finish',
    category: 'Design', tags: ['typography', 'ux', 'reading'], author: 'maya', featured: true, daysAgo: 4,
    cover: img('reading-ux'),
    excerpt: 'Line length, rhythm and restraint: the small typographic decisions that decide whether a reader reaches your last paragraph.',
    body: p(
      'Most articles are abandoned in the first thirty seconds. Not because the ideas are weak, but because the page is tiring to read.',
      '<h2>Measure: 60 to 75 characters</h2>',
      'A comfortable line holds roughly ten to twelve words. Wider than that and the eye loses its place on the return sweep; narrower and the rhythm turns choppy.',
      '<h2>Give the text room to breathe</h2>',
      'Generous line height — around 1.6 to 1.8 for body copy — and clear space between paragraphs make long reads feel lighter. Headings should sit closer to the text they introduce than to the text above them.',
      '<h2>Remove, then remove again</h2>',
      'Sidebars, pop-ups and sticky banners compete with the one thing the reader came for. A reading view earns trust by getting out of the way.',
      'Good reading design is invisible. Readers will not compliment it; they will simply finish.',
    ),
  },
  {
    title: 'A Practical Guide to Evaluating Small Language Models',
    category: 'AI & Data', tags: ['machine-learning', 'llm', 'evaluation'], author: 'lena', featured: true, daysAgo: 6,
    cover: img('slm-eval'),
    excerpt: 'Leaderboards tell you little about your use case. Here is a lightweight evaluation loop you can run in an afternoon.',
    body: p(
      'Public benchmarks are a starting point, not an answer. The model that tops a leaderboard may stumble on your domain vocabulary, your formatting needs or your latency budget.',
      '<h2>Build a golden set first</h2>',
      'Collect fifty to a hundred real inputs from your product, and write down what a good answer looks like for each. This small set will teach you more than any public score.',
      '<h2>Score what matters</h2>',
      '<ol><li><p><strong>Correctness</strong> — is the answer right?</p></li><li><p><strong>Format</strong> — does it parse, every time?</p></li><li><p><strong>Cost and latency</strong> — at your real traffic, not a demo.</p></li></ol>',
      '<pre><code class="language-python">results = [score(model(x), gold) for x, gold in golden_set]\nprint(sum(results) / len(results))</code></pre>',
      'Re-run the loop whenever you change prompts or models. Evaluation is not a phase; it is a habit.',
    ),
  },
  {
    title: 'Deep Work in an Open-Plan World',
    category: 'Productivity', tags: ['focus', 'habits', 'remote-work'], author: 'maya', daysAgo: 9,
    cover: img('deep-work'),
    excerpt: 'You cannot always choose your office, but you can choose how you protect your attention inside it.',
    body: p(
      'Focus is less about willpower than about environment. When the environment is noisy, you have to build walls out of habits instead of bricks.',
      '<h2>Time-box the shallow work</h2>',
      'Batch email and chat into two or three windows a day. Outside them, notifications stay off. Most messages can wait ninety minutes; very few people will notice.',
      '<h2>Make focus visible</h2>',
      'A calendar block titled "writing" is a quiet signal to colleagues. Headphones are a louder one. Use both.',
      'The goal is not to be unreachable. It is to be reachable on purpose.',
    ),
  },
  {
    title: 'What I Learned Reviewing 500 Pull Requests',
    category: 'Career', tags: ['code-review', 'teamwork', 'engineering-culture'], author: 'arjun', daysAgo: 12,
    cover: img('pull-requests'),
    excerpt: 'Code review is a conversation about the codebase you want to have next year. Patterns from a year of reviewing.',
    body: p(
      'After a year of reviewing most of my team\'s changes, the biggest lesson was that the best reviews are not the ones that catch the most bugs.',
      '<h2>Small changes get better reviews</h2>',
      'A 50-line change gets thoughtful comments. A 1,500-line change gets "looks good to me". If you want real feedback, make it easy to give.',
      '<h2>Separate taste from correctness</h2>',
      'Prefix stylistic suggestions with "nit:" so authors know what is blocking and what is optional. It lowers the temperature of every thread.',
      '<h2>Praise in public</h2>',
      'When someone writes a clever test or a clear commit message, say so. Review is how a team learns what "good" means.',
    ),
  },
  {
    title: 'Postgres Full-Text Search Is Probably Enough',
    category: 'Engineering', tags: ['postgres', 'search', 'databases'], author: 'arjun', daysAgo: 15,
    cover: img('pg-search'),
    excerpt: 'Before you add a search cluster, try tsvector, weights and a GIN index. You might be surprised how far it goes.',
    body: p(
      'For a catalogue of tens or hundreds of thousands of documents, PostgreSQL\'s built-in full-text search is fast, relevant and has zero extra moving parts.',
      '<h2>Weighted vectors</h2>',
      'Store a generated <code>tsvector</code> that weights the title above the summary and the summary above the body. Ranking with <code>ts_rank</code> then favours title matches naturally.',
      '<pre><code class="language-sql">setweight(to_tsvector(\'english\', title), \'A\') ||\nsetweight(to_tsvector(\'english\', body), \'C\')</code></pre>',
      '<h2>Index it</h2>',
      'A GIN index on the vector keeps queries in single-digit milliseconds. Add a trigram index for fuzzy prefix suggestions and you have a respectable search box.',
      'When you genuinely outgrow it, you will know — and you will have a clear list of requirements for whatever comes next.',
    ),
  },
  {
    title: 'Colour Systems That Survive Dark Mode',
    category: 'Design', tags: ['design-systems', 'accessibility', 'color'], author: 'maya', daysAgo: 19,
    cover: img('dark-mode'),
    excerpt: 'Inverting your palette is not a dark theme. How to build colour tokens that hold up in both modes.',
    body: p(
      'A dark theme is not the light theme with the colours flipped. Saturated brand colours glow uncomfortably on dark backgrounds, and pure black makes text shimmer.',
      '<h2>Name colours by role</h2>',
      'Tokens like <em>surface</em>, <em>text-muted</em> and <em>accent</em> let each theme choose its own values while components stay unchanged.',
      '<h2>Check contrast in both modes</h2>',
      'Aim for at least 4.5:1 for body text. Muted text is where most themes fail, so test it first.',
      'Done well, readers will not think about the theme at all. They will just keep reading late into the night.',
    ),
  },
  {
    title: 'From Notebook to Production: Shipping Your First ML Feature',
    category: 'AI & Data', tags: ['machine-learning', 'mlops', 'python'], author: 'lena', daysAgo: 23,
    cover: img('notebook-prod'),
    excerpt: 'The model is twenty percent of the work. The rest is data contracts, monitoring and a fallback for when things go wrong.',
    body: p(
      'A model that scores well in a notebook is a promising prototype. A model in production is a system with inputs that drift, dependencies that break and users who notice.',
      '<h2>Write down the data contract</h2>',
      'Which features, which types, which ranges? Validate them at the boundary so bad data fails loudly instead of silently degrading predictions.',
      '<h2>Always have a fallback</h2>',
      'A simple heuristic that runs when the model is unavailable keeps the product working. Users forgive a slightly worse answer far more readily than an error page.',
      '<h2>Monitor outcomes, not just uptime</h2>',
      'Track prediction distributions over time. Drift shows up there weeks before anyone files a bug.',
    ),
  },
  {
    title: 'The Case for Writing Things Down',
    category: 'Culture', tags: ['writing', 'remote-work', 'teamwork'], author: 'editor', daysAgo: 27,
    cover: img('writing-down'),
    excerpt: 'Written culture scales in a way meetings never will. A short argument for the humble design doc.',
    body: p(
      'A meeting reaches the people in the room. A document reaches everyone who will ever need the decision, including the people who join next year.',
      '<h2>Writing is thinking</h2>',
      'Half-formed ideas survive conversation; they rarely survive a page. Writing the proposal down is often how you discover it was not ready.',
      '<h2>Keep it short</h2>',
      'A good design doc fits on two pages: the problem, the options considered, the decision and what would make you revisit it.',
      'Start small: write up the next decision your team makes, and link it from wherever people will look for it.',
    ),
  },
  {
    title: 'Learning in Public as a Student Developer',
    category: 'Career', tags: ['learning', 'writing', 'portfolio'], author: 'lena', daysAgo: 31,
    cover: img('learning-public'),
    excerpt: 'Blog posts, small open-source fixes and honest write-ups of failed projects make a stronger portfolio than a perfect résumé.',
    body: p(
      'Recruiters read hundreds of identical résumés. A thoughtful write-up of a project — including what went wrong — stands out immediately.',
      '<h2>Document the journey</h2>',
      'Write about the bug that took three days, the library you misunderstood, the refactor you are proud of. Specific beats impressive.',
      '<h2>Ship small things often</h2>',
      'A tiny tool that works and has a README is worth more than an ambitious one that never leaves your laptop.',
      'Over a year these small artefacts add up to something a résumé cannot show: how you think.',
    ),
  },
  {
    title: 'Rate Limiting Without Tears',
    category: 'Engineering', tags: ['security', 'api', 'reliability'], author: 'arjun', daysAgo: 38,
    cover: img('rate-limit'),
    excerpt: 'Token buckets, sliding windows and where to put the limiter. A practical tour for API builders.',
    body: p(
      'Every public API eventually meets a script that calls it in a tight loop. Rate limiting is how you stay polite to everyone else.',
      '<h2>Limit by the right key</h2>',
      'Authenticated routes should be limited per user; login and signup per IP. Sensitive endpoints such as password reset deserve their own, much stricter budget.',
      '<h2>Return useful headers</h2>',
      'Tell clients how many requests remain and when the window resets. Well-behaved clients will back off on their own.',
      'Start generous, watch the numbers, and tighten where abuse actually appears.',
    ),
  },
  {
    title: 'Notes on Building a Second Brain That You Actually Use',
    category: 'Productivity', tags: ['notes', 'habits', 'writing'], author: 'maya', daysAgo: 45,
    cover: img('second-brain'),
    excerpt: 'Most note systems collapse under their own structure. Fewer folders, more links, and a weekly review.',
    body: p(
      'The perfect note-taking system is the one you open every day. Complexity is the enemy: every extra folder is a decision you must make while your idea evaporates.',
      '<h2>Capture fast, organise later</h2>',
      'Drop everything into one inbox. Once a week, link notes to the projects they serve and delete the rest without guilt.',
      'Your notes exist to help you make things. If they are not doing that, simplify until they are.',
    ),
  },
  // Non-published examples so every dashboard state has data.
  {
    title: 'Understanding Vector Databases',
    category: 'AI & Data', tags: ['machine-learning', 'databases'], author: 'lena', status: 'PENDING_REVIEW', daysAgo: 1,
    cover: img('vector-db'),
    excerpt: 'Embeddings, nearest neighbours and when you do not need a dedicated vector store at all.',
    body: p(
      'Vector databases store embeddings — lists of numbers that capture meaning — and answer the question "what is most similar to this?" quickly.',
      'For many applications, an extension to your existing database is enough. This article walks through the trade-offs between approximate indexes and exact search, and how to decide.',
    ),
  },
  {
    title: 'A Field Guide to Accessible Forms',
    category: 'Design', tags: ['accessibility', 'ux'], author: 'maya', status: 'DRAFT', daysAgo: 0,
    cover: img('a11y-forms'),
    excerpt: 'Labels, errors and focus order: getting forms right for everyone.',
    body: p('Every input needs a visible label. Placeholder text is not a label: it disappears as soon as someone starts typing, taking the instructions with it.'),
  },
  {
    title: 'Why Your Side Project Needs a Changelog',
    category: 'Engineering', tags: ['open-source', 'writing'], author: 'arjun', status: 'SCHEDULED', daysAgo: -3,
    cover: img('changelog'),
    excerpt: 'A changelog is a promise to your users and a diary for your future self.',
    body: p(
      'A changelog turns a stream of commits into a story your users can follow. It also forces you to ask, release by release, what actually changed for them.',
      'Keep it human: group entries into added, changed and fixed, and write each one for the reader rather than the compiler.',
    ),
  },
  {
    title: '10 Tips To Go Viral Fast',
    category: 'Culture', tags: ['growth'], author: 'lena', status: 'REJECTED', daysAgo: 8,
    cover: img('viral'),
    excerpt: 'A short list post that needed more substance.',
    body: p('This draft lists ten tips without explaining any of them. It was sent back with a request for examples and sources.'),
  },
];

export const commentPool = [
  'This is exactly the nudge I needed this week. Thank you for writing it.',
  'Great piece. Do you have any recommended reading to go deeper on this?',
  'I tried this approach on my team last quarter and it worked surprisingly well.',
  'Respectfully disagree on one point — in my experience the trade-off depends heavily on team size.',
  'Bookmarked. The section in the middle is going straight into our onboarding docs.',
  'Clear and practical. More of this, please!',
  'Could you expand on how this works at larger scale?',
  'The examples made it click for me.',
];

export const replyPool = [
  'Good question — I am planning a follow-up on exactly that.',
  'Agreed, team size changes everything. Thanks for adding that nuance.',
  'Same experience here!',
  'Glad it helped.',
];
