import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { ArticleCard, Paged } from '@/lib/types';
import { PageHeader } from '@/components/ui/PageHeader';
import { AnalyticsView } from '@/components/charts/AnalyticsView';

export default function AnalyticsPage() {
  const [params, setParams] = useSearchParams();
  const articleId = params.get('article') ?? undefined;
  const { data } = useQuery({
    queryKey: ['my-articles', 'PUBLISHED', 'all'],
    queryFn: async () => (await api.get<Paged<ArticleCard>>('/articles/mine', { params: { status: 'PUBLISHED', limit: 50 } })).data.items,
  });
  return (
    <div>
      <PageHeader
        title="Analytics"
        description="Every figure is counted from recorded reads, likes and comments in the selected period."
        actions={
          <>
            <label className="sr-only" htmlFor="article-filter">Article</label>
            <select id="article-filter" className="input w-64" value={articleId ?? ''} onChange={(e) => setParams(e.target.value ? { article: e.target.value } : {})}>
              <option value="">All articles</option>
              {data?.map((a) => <option key={a.id} value={a.id}>{a.title}</option>)}
            </select>
          </>
        }
      />
      <AnalyticsView endpoint="/analytics/author" articleId={articleId} />
    </div>
  );
}
