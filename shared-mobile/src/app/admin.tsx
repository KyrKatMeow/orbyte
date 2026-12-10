import { useCallback, useEffect, useMemo, useState } from 'react';
import { router } from 'expo-router';
import { ActivityIndicator, FlatList, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { mobileTheme, Header, InlineError, PrimaryButton, ScreenFrame, SectionTitle, Surface, EmptyState} from '../components/AppChrome';
import { OrbyteImage } from '../components/OrbyteImage';
import { api } from '../core/api/client';
import { useApp } from '../core/state/app-context';

type Section = 'overview' | 'reports' | 'appeals' | 'users' | 'creators';
type Analytics = {
  totals?: { accounts?: number; servers?: number; plus_users?: number; daily_active?: number; weekly_active?: number; monthly_active?: number };
  range_summary?: { messages?: number; new_accounts?: number; new_servers?: number };
  most_active?: { id: string; username: string; display_name?: string; message_count?: number }[];
};
type AdminReport = {
  id: string; target_type: string; target_id: string; reason: string; subcategory?: string; details?: string;
  status: string; created_at?: number; resolution?: string; reporter_username?: string; target_username?: string;
  message_content?: string; message_author_id?: string;
};
type AdminAppeal = {
  id: string; violation_type?: string; severity?: string; action?: string; violation_reason?: string;
  reason?: string; status: string; resolution?: string; username?: string; discriminator?: string;
};
type AdminAccount = {
  id: string; username: string; display_name?: string; avatar_url?: string; discriminator?: string;
  role?: string; support_active?: boolean | number; account_status?: string; plus_active?: boolean | number;
  diamonds?: number; created_at?: number;
};
type CreatorSubmission = {
  id: string; video_url?: string; title?: string; notes?: string; status?: string; username?: string;
  display_name?: string; created_at?: number; review_note?: string;
};
type Decision = { kind: 'report' | 'appeal'; id: string; status: string; title: string };
type ReportContextMessage = { id: string; user_id?: string; username?: string; display_name?: string; avatar_url?: string | null; content?: string; created_at?: number };
type ReportContext = {
  report?: { reason?: string; status?: string; target_type?: string; target_id?: string; details?: string; subcategory?: string; message_content?: string };
  reporter?: { username?: string; display_name?: string; avatar_url?: string | null };
  target_user?: { id?: string; username?: string; display_name?: string; avatar_url?: string | null; account_status?: string; about?: string };
  server?: { name?: string; member_count?: number; description?: string; channels?: { id?: string; name?: string }[] };
  conversation?: { title?: string; reported_message_id?: string; messages?: ReportContextMessage[] };
};

const ranges = [['7d', '7 days'], ['1m', '1 month'], ['3m', '3 months'], ['6m', '6 months'], ['year', 'This year'], ['all', 'All time']] as const;
const reportStatuses = ['open', 'reviewing', 'resolved', 'dismissed', 'all'];
const appealStatuses = ['pending', 'reviewing', 'accepted', 'rejected', 'all'];
const creatorStatuses = ['pending', 'accepted', 'rejected', 'all'];

export default function AdminPanelRoute() {
  const { token, me } = useApp();
  const actorRole = (me?.role || '').toLowerCase();
  const isAdmin = actorRole === 'admin' || actorRole === 'owner';
  const isStaff = isAdmin || actorRole === 'moderator';
  const [section, setSection] = useState<Section>('overview');
  const [range, setRange] = useState<(typeof ranges)[number][0]>('7d');
  const [reportStatus, setReportStatus] = useState('open');
  const [appealStatus, setAppealStatus] = useState('pending');
  const [creatorStatus, setCreatorStatus] = useState('pending');
  const [query, setQuery] = useState('');
  const [analytics, setAnalytics] = useState<Analytics | null>(null);
  const [reports, setReports] = useState<AdminReport[]>([]);
  const [appeals, setAppeals] = useState<AdminAppeal[]>([]);
  const [accounts, setAccounts] = useState<AdminAccount[]>([]);
  const [creators, setCreators] = useState<CreatorSubmission[]>([]);
  const [loadedAppealStatus, setLoadedAppealStatus] = useState<string | null>(null);
  const [loadedCreatorStatus, setLoadedCreatorStatus] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [decision, setDecision] = useState<Decision | null>(null);
  const [decisionNote, setDecisionNote] = useState('');
  const [issueReport, setIssueReport] = useState<AdminReport | null>(null);
  const [contextReport, setContextReport] = useState<AdminReport | null>(null);
  const [context, setContext] = useState<ReportContext | null>(null);
  const [contextLoading, setContextLoading] = useState(false);
  const [contextError, setContextError] = useState<string | null>(null);
  const [violationTitle, setViolationTitle] = useState('');
  const [violationSeverity, setViolationSeverity] = useState('medium');
  const [violationAction, setViolationAction] = useState('warning');
  const [violationNote, setViolationNote] = useState('');
  const [busy, setBusy] = useState(false);

  const availableSections = useMemo(() => {
    const values: { id: Section; title: string }[] = [];
    if (isAdmin) values.push({ id: 'overview', title: 'Overview' });
    values.push({ id: 'reports', title: 'Reports' }, { id: 'appeals', title: 'Appeals' }, { id: 'users', title: 'Users' });
    if (isAdmin) values.push({ id: 'creators', title: 'Creators' });
    return values;
  }, [isAdmin]);

  const load = useCallback(async () => {
    if (!token || !isStaff) return;
    setLoading(true); setError(null);
    try {
      if (section === 'overview') {
        if (!isAdmin) return;
        setAnalytics(await api.get<Analytics>(`/api/admin/analytics?range=${encodeURIComponent(range)}`, token));
      } else if (section === 'reports') {
        const result = await api.get<{ reports?: AdminReport[] }>(`/api/admin/reports?status=${encodeURIComponent(reportStatus)}`, token);
        setReports(result.reports || []);
      } else if (section === 'appeals') {
        const requestedStatus = appealStatus;
        const result = await api.get<{ appeals?: AdminAppeal[] }>(`/api/admin/appeals?status=${encodeURIComponent(requestedStatus)}`, token);
        setAppeals(result.appeals || []); setLoadedAppealStatus(requestedStatus);
      } else if (section === 'users') {
        const suffix = query.trim() ? `?query=${encodeURIComponent(query.trim())}` : '';
        const result = await api.get<{ users?: AdminAccount[] }>(`/api/admin/users${suffix}`, token);
        setAccounts(result.users || []);
      } else if (section === 'creators' && isAdmin) {
        const requestedStatus = creatorStatus;
        const result = await api.get<{ submissions?: CreatorSubmission[] }>(`/api/admin/creator-submissions?status=${encodeURIComponent(requestedStatus)}`, token);
        setCreators(result.submissions || []); setLoadedCreatorStatus(requestedStatus);
      }
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not load admin data.'); }
    finally { setLoading(false); }
  }, [appealStatus, creatorStatus, isAdmin, isStaff, query, range, reportStatus, section, token]);

  useEffect(() => {
    let active = true;
    const timeout = setTimeout(() => { if (active) void load(); }, section === 'users' ? 250 : 0);
    return () => { active = false; clearTimeout(timeout); };
  }, [load, section]);

  async function submitDecision() {
    if (!token || !decision) return;
    if (decision.kind === 'appeal' && decision.status !== 'reviewing' && !decisionNote.trim()) {
      setError('A decision note is required for an accepted or rejected appeal.'); return;
    }
    setBusy(true); setError(null);
    try {
      const path = `/api/admin/${decision.kind === 'report' ? 'reports' : 'appeals'}/${encodeURIComponent(decision.id)}`;
      await api.post(path, { status: decision.status, resolution: decisionNote.trim() }, token);
      setDecision(null); setDecisionNote(''); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not save this review.'); }
    finally { setBusy(false); }
  }

  function openDecision(kind: Decision['kind'], id: string, status: string, title: string) {
    setDecision({ kind, id, status, title }); setDecisionNote(''); setError(null);
  }

  async function openReportContext(report: AdminReport) {
    if (!token) return;
    setContextReport(report); setContext(null); setContextError(null); setContextLoading(true);
    try { setContext(await api.get<ReportContext>(`/api/admin/reports/${encodeURIComponent(report.id)}/context`, token)); }
    catch (cause) { setContextError(cause instanceof Error ? cause.message : 'Could not load report context.'); }
    finally { setContextLoading(false); }
  }

  async function issueViolation() {
    if (!token || !issueReport) return;
    const targetUserID = issueReport.target_type === 'user' ? issueReport.target_id
      : issueReport.target_type === 'message' ? issueReport.message_author_id : undefined;
    if (!targetUserID) { setError('This report does not identify an account to issue a violation to.'); return; }
    if (!violationTitle.trim() || !violationNote.trim()) { setError('Enter a title and moderator note.'); return; }
    setBusy(true); setError(null);
    try {
      await api.post(`/api/admin/users/${encodeURIComponent(targetUserID)}/violations`, {
        violation_title: violationTitle.trim(), severity: violationSeverity, account_action: violationAction,
        moderator_note: violationNote.trim(), report_id: issueReport.id,
      }, token);
      setIssueReport(null); setViolationTitle(''); setViolationNote(''); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not add this violation.'); }
    finally { setBusy(false); }
  }

  async function decideCreator(submission: CreatorSubmission, decisionValue: 'accepted' | 'rejected') {
    if (!token) return;
    setBusy(true); setError(null);
    try {
      await api.post(`/api/admin/creator-submissions/${encodeURIComponent(submission.id)}/decision`, { decision: decisionValue, note: decisionNote.trim() }, token);
      setDecisionNote(''); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not review this submission.'); }
    finally { setBusy(false); }
  }

  if (!isStaff) {
    return <ScreenFrame><Header title="Admin Panel" onBack/><EmptyState title="Staff Access Required" detail="This area is available to authorized Orbyte staff accounts." symbol="⛨"/></ScreenFrame>;
  }

  return <ScreenFrame>
    <Header title="Admin Panel" onBack action={() => void load()} actionLabel={loading ? '…' : '↻'} />
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>
      {availableSections.map(item => <Pressable key={item.id} onPress={() => setSection(item.id)} style={[styles.tab, section === item.id && styles.tabActive]}><Text style={[styles.tabText, section === item.id && styles.tabTextActive]}>{item.title}</Text></Pressable>)}
    </ScrollView>
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      {error ? <InlineError message={error} retry={() => void load()} /> : null}
      {section === 'overview' && isAdmin ? <>
        <SectionTitle>Analytics range</SectionTitle><ChoiceBar values={ranges.map(([value, label]) => [value, label])} selected={range} onSelect={value => setRange(value as typeof range)} />
        {loading && !analytics ? <Surface><Text style={styles.muted}>Loading platform analytics…</Text></Surface> : analytics ? <>
          <View style={styles.metrics}>{metric('Accounts', analytics.totals?.accounts)}{metric('Servers', analytics.totals?.servers)}{metric('Orbyte Plus', analytics.totals?.plus_users)}{metric('Active today', analytics.totals?.daily_active)}{metric('Active this week', analytics.totals?.weekly_active)}{metric('Active this month', analytics.totals?.monthly_active)}{metric('Messages in range', analytics.range_summary?.messages)}{metric('New accounts', analytics.range_summary?.new_accounts)}</View>
          {analytics.most_active?.length ? <><SectionTitle>Most active accounts</SectionTitle><Surface contentStyle={{ paddingVertical: 2 }}>{analytics.most_active.map(user => <View key={user.id} style={styles.auditRow}><Text style={styles.rowTitle}>{user.display_name || user.username}</Text><Text style={styles.muted}>@{user.username} · {user.message_count || 0} messages</Text></View>)}</Surface></> : null}
          <Text style={styles.muted}>Analytics are supplied by Orbyte’s admin API. Active-user totals use recent presence; historical activity counts messages.</Text>
        </> : !loading ? <EmptyState title="No Analytics" detail="No analytics were returned for this date range." symbol="▤"/> : null}
      </> : null}

      {section === 'reports' ? <>
        <SectionTitle>Report status</SectionTitle><ChoiceBar values={reportStatuses.map(value => [value, humanize(value)])} selected={reportStatus} onSelect={setReportStatus}/>
        {loading && !reports.length ? <Loading label="Loading reports…"/> : reports.length ? reports.map(report => <Surface key={report.id} contentStyle={styles.card}>
          <View style={styles.heading}><Text style={styles.rowTitle}>{humanize(report.reason)}</Text><StatusBadge value={report.status}/></View>
          <Text style={styles.muted}>{humanize(report.target_type)} · reported by @{report.reporter_username || 'unknown'}</Text>
          {report.target_username ? <Text style={styles.body}>Target: @{report.target_username}</Text> : null}
          {report.subcategory ? <Text style={styles.body}>{humanize(report.subcategory)}</Text> : null}
          {report.details ? <Text style={styles.body}>{report.details}</Text> : null}
          {report.message_content ? <Surface contentStyle={styles.quote}><Text style={styles.body}>Reported message: {report.message_content}</Text></Surface> : null}
          <Text style={styles.muted}>{formatDate(report.created_at)}</Text>
          <PrimaryButton title="Open Full Context" secondary onPress={() => void openReportContext(report)} />
          {['open', 'reviewing'].includes(report.status) ? <View style={styles.actionRow}>
            {report.status === 'open' ? <SmallAction label="Start Review" onPress={() => openDecision('report', report.id, 'reviewing', 'Start Report Review')}/> : null}
            <SmallAction label="Resolve" primary onPress={() => openDecision('report', report.id, 'resolved', 'Resolve Report')}/>
            <SmallAction label="Dismiss" destructive onPress={() => openDecision('report', report.id, 'dismissed', 'Dismiss Report')}/>
          </View> : null}
          {isStaff && (report.target_type === 'user' || (report.target_type === 'message' && report.message_author_id)) ? <PrimaryButton title="Add Violation" secondary onPress={() => { setIssueReport(report); setViolationTitle(''); setViolationNote(''); setError(null); }}/> : null}
        </Surface>) : !loading ? <EmptyState title="No Reports" detail="There are no reports in this queue." symbol="✓"/> : null}
      </> : null}

      {section === 'appeals' ? <>
        <SectionTitle>Appeal status</SectionTitle><ChoiceBar values={appealStatuses.map(value => [value, humanize(value)])} selected={appealStatus} onSelect={setAppealStatus}/>
        {loading && loadedAppealStatus !== appealStatus ? <Loading label="Loading appeals…"/> : loadedAppealStatus === appealStatus && appeals.length ? appeals.map(appeal => <Surface key={appeal.id} contentStyle={styles.card}>
          <View style={styles.heading}><Text style={styles.rowTitle}>{appeal.violation_type || 'Community Guidelines violation'}</Text><StatusBadge value={appeal.status}/></View>
          <Text style={styles.muted}>@{appeal.username || 'unknown'}#{appeal.discriminator || '0000'} · {humanize(appeal.severity || 'medium')} · {humanize(appeal.action || 'warning')}</Text>
          <Text style={styles.body}>Original action: {appeal.violation_reason || '—'}</Text><Text style={styles.body}>Appeal: {appeal.reason || '—'}</Text>
          {appeal.resolution ? <Text style={styles.muted}>Decision: {appeal.resolution}</Text> : null}
          {['pending', 'reviewing'].includes(appeal.status) ? <View style={styles.actionRow}>
            {appeal.status === 'pending' ? <SmallAction label="Start Review" onPress={() => openDecision('appeal', appeal.id, 'reviewing', 'Start Appeal Review')}/> : null}
            <SmallAction label="Accept" primary onPress={() => openDecision('appeal', appeal.id, 'accepted', 'Accept Appeal')}/><SmallAction label="Reject" destructive onPress={() => openDecision('appeal', appeal.id, 'rejected', 'Reject Appeal')}/>
          </View> : null}
        </Surface>) : loadedAppealStatus === appealStatus && !loading ? <EmptyState title="No Appeals" detail="There are no account appeals in this queue." symbol="✓"/> : null}
      </> : null}

      {section === 'users' ? <>
        <TextInput value={query} onChangeText={setQuery} style={styles.search} placeholder="Search by username or account ID" placeholderTextColor={mobileTheme.muted} autoCapitalize="none"/>
        {loading && !accounts.length ? <Loading label="Loading accounts…"/> : accounts.length ? accounts.map(account => <Surface key={account.id} contentStyle={styles.card}>
          <View style={styles.accountHeading}><View style={styles.avatar}>{account.avatar_url ? <OrbyteImage uri={account.avatar_url} style={styles.avatarImage}/> : <Text style={styles.avatarLetter}>{(account.display_name || account.username || '?').slice(0, 1).toUpperCase()}</Text>}</View><View style={{flex: 1}}><Text style={styles.rowTitle}>{account.display_name || account.username}</Text><Text style={styles.muted}>@{account.username}#{account.discriminator || '0000'}</Text></View><StatusBadge value={account.account_status || 'active'}/></View>
          <Text style={styles.body}>Role: {account.support_active ? 'Support' : account.role || 'user'} · {account.plus_active ? 'Plus' : 'Free'} · ◆ {account.diamonds || 0}</Text>
          <Text style={styles.muted}>Created {formatDate(account.created_at)}</Text>
          <PrimaryButton title="Open Profile" secondary onPress={() => routerProfile(account.id)}/>
        </Surface>) : !loading ? <EmptyState title="No Accounts" detail={query.trim() ? 'No accounts matched your search.' : 'No accounts were returned.'} symbol="◉"/> : null}
      </> : null}

      {section === 'creators' && isAdmin ? <>
        <SectionTitle>Creator submission status</SectionTitle><ChoiceBar values={creatorStatuses.map(value => [value, humanize(value)])} selected={creatorStatus} onSelect={setCreatorStatus}/>
        {loading && loadedCreatorStatus !== creatorStatus ? <Loading label="Loading creator submissions…"/> : loadedCreatorStatus === creatorStatus && creators.length ? creators.map(submission => <Surface key={submission.id} contentStyle={styles.card}>
          <View style={styles.heading}><Text style={styles.rowTitle}>{submission.title || 'Creator video'}</Text><StatusBadge value={submission.status || 'pending'}/></View>
          <Text style={styles.muted}>Submitted by @{submission.username || submission.display_name || 'creator'} · {formatDate(submission.created_at)}</Text>
          {submission.notes ? <Text style={styles.body}>{submission.notes}</Text> : null}
          {submission.video_url ? <Text selectable style={styles.link}>{submission.video_url}</Text> : null}
          {submission.review_note ? <Text style={styles.muted}>Review note: {submission.review_note}</Text> : null}
          {submission.status === 'pending' ? <View style={styles.actionRow}><SmallAction label="Accept" primary onPress={() => void decideCreator(submission, 'accepted')}/><SmallAction label="Reject" destructive onPress={() => void decideCreator(submission, 'rejected')}/></View> : null}
          {submission.status === 'pending' ? <TextInput value={decisionNote} onChangeText={setDecisionNote} style={styles.input} placeholder="Reviewer note (optional)" placeholderTextColor={mobileTheme.muted} multiline/> : null}
          {submission.status === 'pending' ? <Text style={styles.muted}>Accepting grants 30 days of Plus, 25 Diamonds, and the Contributor badge once.</Text> : null}
        </Surface>) : loadedCreatorStatus === creatorStatus && !loading ? <EmptyState title="Review Queue Is Clear" detail="There are no creator submissions in this queue." symbol="✓"/> : null}
      </> : null}
    </ScrollView>

    <Modal visible={contextReport !== null} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setContextReport(null)}>
      <ScreenFrame>
        <Header title="Report Context" onBack action={() => contextReport && void openReportContext(contextReport)} actionLabel={contextLoading ? '…' : '↻'} />
        {contextLoading && !context ? <View style={styles.contextLoading}><ActivityIndicator/><Text style={styles.muted}>Loading audited report context…</Text></View> : null}
        {contextError ? <InlineError message={contextError} retry={() => contextReport && void openReportContext(contextReport)} /> : null}
        {context ? <>
          {context.conversation?.messages?.length ? <FlatList
            data={context.conversation.messages}
            keyExtractor={message => message.id}
            initialNumToRender={12}
            maxToRenderPerBatch={12}
            windowSize={7}
            contentContainerStyle={styles.contextList}
            ListHeaderComponent={<ReportContextSummary data={context} fallback={contextReport}/>}
            renderItem={({ item }) => <View style={[styles.contextMessage, item.id === context.conversation?.reported_message_id && styles.contextReported]}>
              <View style={styles.contextAvatar}>{item.avatar_url ? <OrbyteImage uri={item.avatar_url} style={styles.contextAvatarImage}/> : <Text style={styles.avatarLetter}>{(item.display_name || item.username || '?').slice(0, 1).toUpperCase()}</Text>}</View>
              <View style={styles.contextMessageCopy}><Text style={styles.rowTitle}>{item.display_name || item.username || 'Orbyte user'} <Text style={styles.muted}>@{item.username || 'unknown'}</Text></Text><Text style={styles.body}>{item.content || '[No text content]'}</Text><Text style={styles.muted}>{formatDate(item.created_at)}</Text></View>
            </View>}
          /> : context.report ? <ScrollView contentContainerStyle={styles.contextList}><ReportContextSummary data={context} fallback={contextReport}/></ScrollView> : null}
        </> : null}
      </ScreenFrame>
    </Modal>

    <Modal visible={decision !== null} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setDecision(null)}>
      <ScreenFrame><Header title={decision?.title || 'Review'} onBack action={() => void submitDecision()} actionLabel={busy ? '…' : 'Save'}/><ScrollView contentContainerStyle={styles.modalContent}><Text style={styles.body}>{decision?.kind === 'appeal' ? 'Your decision is applied to the appeal and the linked account violation.' : 'The report status and moderator note are saved to the report.'}</Text><TextInput value={decisionNote} onChangeText={setDecisionNote} style={[styles.input, styles.multiline]} placeholder={decision?.kind === 'appeal' && decision.status !== 'reviewing' ? 'Decision note (required)' : 'Moderator note (optional)'} placeholderTextColor={mobileTheme.muted} multiline/><PrimaryButton title={busy ? 'Saving…' : 'Confirm'} onPress={() => void submitDecision()} disabled={busy}/><PrimaryButton title="Cancel" secondary onPress={() => setDecision(null)} disabled={busy}/></ScrollView></ScreenFrame>
    </Modal>

    <Modal visible={issueReport !== null} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setIssueReport(null)}>
      <ScreenFrame><Header title="Add Violation" onBack action={() => void issueViolation()} actionLabel={busy ? '…' : 'Issue'}/><ScrollView contentContainerStyle={styles.modalContent}>
        <TextInput value={violationTitle} onChangeText={setViolationTitle} style={styles.input} placeholder="Violation title" placeholderTextColor={mobileTheme.muted}/>
        <Text style={styles.fieldLabel}>Severity</Text><ChoiceBar values={['low','medium','high','critical'].map(value => [value, humanize(value)])} selected={violationSeverity} onSelect={setViolationSeverity}/>
        <Text style={styles.fieldLabel}>Account action</Text><ChoiceBar values={['warning','temporary_suspension','account_limitation','permanent_ban'].map(value => [value, humanize(value)])} selected={violationAction} onSelect={setViolationAction}/>
        <TextInput value={violationNote} onChangeText={setViolationNote} style={[styles.input, styles.multiline]} placeholder="Moderator note" placeholderTextColor={mobileTheme.muted} multiline/>
        <PrimaryButton title={busy ? 'Issuing…' : 'Issue Violation'} onPress={() => void issueViolation()} disabled={busy}/><PrimaryButton title="Cancel" secondary onPress={() => setIssueReport(null)} disabled={busy}/>
      </ScrollView></ScreenFrame>
    </Modal>
  </ScreenFrame>;

  function routerProfile(accountID: string) {
    router.push({ pathname: '/user/[id]', params: { id: accountID } });
  }
}

function ReportContextSummary({ data, fallback }: { data: ReportContext; fallback: AdminReport | null }) {
  const report = data.report;
  const messages = data.conversation?.messages || [];
  return <View style={styles.contextSummary}>
    <Surface contentStyle={styles.card}>
      <View style={styles.heading}><Text style={styles.rowTitle}>{humanize(report?.reason || fallback?.reason || 'Report')}</Text><StatusBadge value={report?.status || fallback?.status || 'unknown'}/></View>
      <Text style={styles.muted}>Reported by @{data.reporter?.username || fallback?.reporter_username || 'unknown'} · {humanize(report?.target_type || fallback?.target_type || 'content')}</Text>
      {report?.subcategory || fallback?.subcategory ? <Text style={styles.muted}>{humanize(report?.subcategory || fallback?.subcategory || '')}</Text> : null}
      {report?.details || fallback?.details ? <Text style={styles.body}>{report?.details || fallback?.details}</Text> : null}
      {report?.message_content || fallback?.message_content ? <View style={styles.contextReported}><Text style={styles.fieldLabel}>Reported message</Text><Text style={styles.body}>{report?.message_content || fallback?.message_content}</Text></View> : null}
    </Surface>
    {data.target_user ? <Surface contentStyle={styles.card}><Text style={styles.fieldLabel}>Reported account</Text><Text style={styles.rowTitle}>{data.target_user.display_name || data.target_user.username || 'Account'}</Text><Text style={styles.muted}>@{data.target_user.username || 'unknown'} · {humanize(data.target_user.account_status || 'active')}</Text>{data.target_user.about ? <Text style={styles.body}>{data.target_user.about}</Text> : null}</Surface> : null}
    {data.server ? <Surface contentStyle={styles.card}><Text style={styles.fieldLabel}>Server</Text><Text style={styles.rowTitle}>{data.server.name || 'Server'}</Text><Text style={styles.muted}>{data.server.member_count || 0} members · {data.server.channels?.length || 0} channels</Text>{data.server.description ? <Text style={styles.body}>{data.server.description}</Text> : null}</Surface> : null}
    {data.conversation ? <><SectionTitle>{data.conversation.title || 'Conversation'} · {messages.length} messages</SectionTitle><Text style={styles.muted}>The reported message is highlighted below. Context is loaded from the protected report review endpoint.</Text></> : null}
  </View>;
}

function ChoiceBar({ values, selected, onSelect }: { values: readonly (readonly [string, string])[]; selected: string; onSelect: (value: string) => void }) {
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.choices}>{values.map(([value, label]) => <Pressable key={value} onPress={() => onSelect(value)} style={[styles.choice, value === selected && styles.choiceActive]}><Text style={[styles.choiceText, value === selected && styles.choiceTextActive]}>{label}</Text></Pressable>)}</ScrollView>;
}
function SmallAction({ label, onPress, primary, destructive }: { label: string; onPress: () => void; primary?: boolean; destructive?: boolean }) {
  return <Pressable onPress={onPress} style={[styles.smallAction, primary && styles.smallActionPrimary, destructive && styles.smallActionDestructive]}><Text style={styles.smallActionText}>{label}</Text></Pressable>;
}
function StatusBadge({ value }: { value: string }) { return <View style={styles.statusBadge}><Text style={styles.statusText}>{humanize(value)}</Text></View>; }
function Loading({ label }: { label: string }) { return <Surface><Text style={styles.muted}>{label}</Text></Surface>; }
function metric(label: string, value?: number) { return <Surface key={label} style={styles.metric}><View style={styles.metricContent}><Text style={styles.metricValue}>{value === undefined ? '—' : value.toLocaleString()}</Text><Text style={styles.muted}>{label}</Text></View></Surface>; }
function humanize(value: string) { return value.replaceAll('_', ' ').replace(/\b\w/g, letter => letter.toUpperCase()); }
function formatDate(value?: number) { if (!value) return 'Date unavailable'; const date = new Date(value > 10_000_000_000 ? value : value * 1000); return date.toLocaleString(); }

const styles = StyleSheet.create({
  tabs: { paddingHorizontal: 16, paddingBottom: 8, gap: 7, alignItems: 'center' }, tab: { minHeight: 36, flexGrow: 0, flexShrink: 0, alignSelf: 'center', justifyContent: 'center', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 14, backgroundColor: '#24242a' }, tabActive: { backgroundColor: '#4d5ae7' }, tabText: { color: '#b9b9c2', fontSize: 13, fontWeight: '600' }, tabTextActive: { color: '#fff' }, content: { paddingHorizontal: 15, paddingBottom: 120, gap: 7 },
  choices: { gap: 7, paddingHorizontal: 2, paddingBottom: 8, alignItems: 'center' }, choice: { minHeight: 36, flexGrow: 0, flexShrink: 0, alignSelf: 'center', justifyContent: 'center', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, backgroundColor: mobileTheme.raised }, choiceActive: { backgroundColor: '#4b58bc' }, choiceText: { color: '#c5c5cc', fontSize: 12, fontWeight: '600' }, choiceTextActive: { color: '#fff' },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, metric: { flexBasis: '47%', flexGrow: 1, flexShrink: 0, minWidth: 140, minHeight: 84, justifyContent: 'center' }, metricContent: { minHeight: 84, justifyContent: 'center', gap: 5 }, metricValue: { color: '#fff', fontSize: 23, fontWeight: '800', fontVariant: ['tabular-nums'] },
  card: { gap: 8, padding: 15 }, heading: { flexDirection: 'row', alignItems: 'center', gap: 10, justifyContent: 'space-between' }, rowTitle: { flex: 1, color: mobileTheme.text, fontSize: 15, fontWeight: '700' }, muted: { color: '#92929c', fontSize: 12, lineHeight: 18 }, body: { color: '#e0e0e5', fontSize: 14, lineHeight: 20 }, quote: { backgroundColor: '#2b2b32', padding: 11 }, statusBadge: { backgroundColor: mobileTheme.raised, borderRadius: 9, paddingHorizontal: 9, paddingVertical: 5 }, statusText: { color: '#c9c9d1', fontSize: 10, fontWeight: '700' }, actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, paddingTop: 3 }, smallAction: { borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: mobileTheme.raised }, smallActionPrimary: { backgroundColor: '#4f5fe8' }, smallActionDestructive: { backgroundColor: '#6a3038' }, smallActionText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  search: { minHeight: 45, backgroundColor: '#24242a', borderRadius: 14, paddingHorizontal: 13, color: '#fff' }, accountHeading: { flexDirection: 'row', alignItems: 'center', gap: 11 }, avatar: { width: 45, height: 45, borderRadius: 23, overflow: 'hidden', backgroundColor: mobileTheme.accent, alignItems: 'center', justifyContent: 'center' }, avatarImage: StyleSheet.absoluteFill, avatarLetter: { color: '#fff', fontSize: 18, fontWeight: '800' }, auditRow: { paddingVertical: 10, gap: 4, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#383840' }, link: { color: '#aab3ff', fontSize: 12 },
  modalContent: { padding: 18, gap: 12 }, input: { minHeight: 46, borderRadius: 13, borderWidth: 1, borderColor: mobileTheme.raised, paddingHorizontal: 12, color: '#fff', backgroundColor: '#1b1b20' }, multiline: { minHeight: 110, textAlignVertical: 'top', paddingVertical: 12 }, fieldLabel: { color: '#d8d8df', fontSize: 13, fontWeight: '700' },
  contextLoading: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 }, contextList: { paddingHorizontal: 14, paddingBottom: 30, gap: 8 }, contextSummary: { gap: 8 }, contextMessage: { flexDirection: 'row', gap: 10, padding: 10, borderRadius: 13, backgroundColor: mobileTheme.surface }, contextReported: { borderRadius: 12, borderLeftWidth: 3, borderLeftColor: '#e6bd3d', backgroundColor: 'rgba(230,189,61,0.13)', padding: 10 }, contextAvatar: { width: 36, height: 36, borderRadius: 18, overflow: 'hidden', backgroundColor: mobileTheme.accent, alignItems: 'center', justifyContent: 'center' }, contextAvatarImage: StyleSheet.absoluteFill, contextMessageCopy: { flex: 1, gap: 4 },
});
