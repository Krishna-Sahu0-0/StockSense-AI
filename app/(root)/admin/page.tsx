import { administration } from '@/lib/admin';
import AdminForm from '@/components/AdminForm';

export default async function AdminPage() {
    const { catalog, stories, jobs, registrations, sessions, saves, active } = await administration();
    const panel = 'min-w-0 panel p-5';
    const heading = 'mb-4 text-xl font-semibold text-foreground';
    const input = 'mt-2 block w-full field p-3';
    return <div className="mx-auto max-w-5xl space-y-6 text-muted-foreground">
        <h1 className="text-3xl font-bold text-foreground">Administration</h1>
        <section className={panel}>
            <h2 className={heading}>Account activity</h2>
            <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {Object.entries({ 'Signups · 7 days': registrations, 'Unexpired sessions': sessions,
                    'Saved stocks · 7 days': saves, 'Active rules': active }).map(([label, count]) =>
                    <div key={label}><dt className="text-sm">{label}</dt><dd className="text-2xl text-foreground">{count}</dd></div>)}
            </dl>
            <h2 className="mb-2 mt-6 font-semibold text-foreground">Recorded job outcomes</h2>
            {jobs.map(job => <p key={job.name} className="py-1">{job.name} · {job.counts.map(item =>
                item.status + ' ' + item.count).join(' · ') || 'No outcomes'}</p>)}
        </section>
        <div className="grid gap-6 md:grid-cols-2">
            <section className={panel}>
                <h2 className={heading}>Dashboard catalog</h2>
                <AdminForm operation="catalog" version={catalog.version} label="Save catalog">
                    <label className="block">US symbols in display order
                        <textarea className={input} name="symbols" rows={3} required maxLength={400}
                            defaultValue={catalog.symbols.join(', ')} />
                    </label>
                    <p className="text-sm">Enter 1–12 unique Finnhub tickers separated by commas or spaces.</p>
                </AdminForm>
            </section>
            <section className={panel}>
                <h2 className={heading}>News desk</h2>
                <AdminForm operation="draft" version={0} label="Save draft">
                    <label className="block">Headline<input className={input} name="title" maxLength={120} required /></label>
                    <label className="block">Update (plain text)<textarea className={input} name="body" rows={4} maxLength={1500} required /></label>
                </AdminForm>
            </section>
        </div>
        <section className={panel}>
            <h2 className={heading}>Editorial updates</h2>
            {!stories.length && <p>No updates yet.</p>}
            {stories.map(story => <article className="border-t py-4 wrap-anywhere" key={story._id}>
                <p className="text-sm">{story.published ? 'Published' : 'Draft'} · {story.updated.toISOString()}</p>
                <h3 className="font-semibold text-foreground">{story.title}</h3>
                <p className="mb-3">{story.body}</p>
                <AdminForm operation={story.published ? 'unpublish' : 'publish'} version={story.version}
                    label={story.published ? 'Unpublish' : 'Publish'}>
                    <input type="hidden" name="id" value={story._id} />
                </AdminForm>
            </article>)}
        </section>
    </div>;
}
