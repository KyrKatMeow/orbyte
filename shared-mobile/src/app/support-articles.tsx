import { useEffect, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { EmptyState, Header, InlineError, ScreenFrame, SearchField, mobileTheme } from '../components/AppChrome';
import { api } from '../core/api/client';

type Article = { id: string; slug: string; title: string; summary?: string; category?: string; markdown?: string; tags?: string[]; author?: { display_name?: string; username?: string } };

export default function SupportArticlesRoute() {
  const [query, setQuery] = useState('');
  const [articles, setArticles] = useState<Article[]>([]);
  const [selected, setSelected] = useState<Article | null>(null);
  const [related, setRelated] = useState<Article[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      setLoading(true); setError(null);
      const path = `/api/public/support/articles?limit=100${query.trim() ? `&q=${encodeURIComponent(query.trim())}` : ''}`;
      void api.get<{ articles: Article[] }>(path).then(value => { if (active) setArticles(value.articles || []); }).catch(cause => { if (active) setError(cause instanceof Error ? cause.message : 'Help articles could not load.'); }).finally(() => { if (active) setLoading(false); });
    }, query ? 280 : 0);
    return () => { active = false; clearTimeout(timer); };
  }, [query]);
  const openArticle = async (item: Article) => {
    setSelected(item); setRelated([]); setLoading(true); setError(null);
    try { const result = await api.get<{ article: Article; related?: Article[] }>(`/api/public/support/articles/${encodeURIComponent(item.slug)}`); setSelected(result.article); setRelated(result.related || []); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Article could not load.'); }
    finally { setLoading(false); }
  };
  return <ScreenFrame padded={false}><Header title={selected?.title || 'Help Articles'} onBack/>
    {selected ? <ScrollView contentContainerStyle={styles.detail}><Pressable onPress={() => { setSelected(null); setError(null); }}><Text style={styles.link}>‹ All articles</Text></Pressable><Text style={styles.category}>{selected.category || 'Guide'}</Text><Text style={styles.heading}>{selected.title}</Text>{selected.summary ? <Text style={styles.summary}>{selected.summary}</Text> : null}<Text style={styles.author}>By {selected.author?.display_name || selected.author?.username || 'Orbyte Support'}</Text>{error ? <InlineError message={error} retry={() => void openArticle(selected)}/> : null}<Text selectable style={styles.markdown}>{selected.markdown || (loading ? 'Loading article…' : '')}</Text>{related.length ? <><Text style={styles.relatedHeading}>Related articles</Text>{related.map(item => <Pressable key={item.id} onPress={() => void openArticle(item)} style={styles.related}><Text style={styles.title}>{item.title}</Text><Text style={styles.summary}>{item.summary}</Text></Pressable>)}</> : null}</ScrollView>
    : <><View style={styles.search}><SearchField value={query} onChangeText={setQuery} placeholder="Search support guides"/></View>{error ? <View style={styles.search}><InlineError message={error} retry={() => setQuery(value => `${value} `)}/></View> : null}{!loading && !error && !articles.length ? <EmptyState symbol="▤" title="No articles found" detail="Try another search."/> : null}<FlatList data={articles} keyExtractor={item => item.id} renderItem={({ item }) => <Pressable onPress={() => void openArticle(item)} style={styles.row}><Text style={styles.title}>{item.title}</Text><Text numberOfLines={2} style={styles.summary}>{item.summary || item.category}</Text><Text style={styles.category}>{item.category}{item.tags?.length ? ` · ${item.tags.slice(0, 3).join(' · ')}` : ''}</Text></Pressable>}/></>}
  </ScreenFrame>;
}
const styles = StyleSheet.create({ search: { padding: 14 }, row: { padding: 15, marginHorizontal: 13, marginVertical: 4, gap: 5, borderRadius: 13, backgroundColor: mobileTheme.surface }, title: { color: mobileTheme.text, fontSize: 15, fontWeight: '700' }, summary: { color: mobileTheme.secondary, fontSize: 13, lineHeight: 19 }, category: { color: mobileTheme.accent, fontSize: 11, fontWeight: '700', textTransform: 'uppercase' }, detail: { padding: 20, gap: 13, maxWidth: 720, width: '100%', alignSelf: 'center' }, link: { color: mobileTheme.accent, fontWeight: '700' }, heading: { color: mobileTheme.text, fontSize: 26, fontWeight: '700' }, author: { color: mobileTheme.muted, fontSize: 12 }, markdown: { color: mobileTheme.text, fontSize: 15, lineHeight: 23, paddingVertical: 13, borderTopColor: mobileTheme.border, borderTopWidth: 1 }, relatedHeading: { color: mobileTheme.text, fontSize: 18, fontWeight: '700' }, related: { padding: 13, borderRadius: 12, backgroundColor: mobileTheme.surface, gap: 4 } });
