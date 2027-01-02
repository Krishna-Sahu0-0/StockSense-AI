import { administration } from '@/lib/admin';
import AdminForm from '@/components/AdminForm';
import { NewsTime } from '@/components/NewsList';
import { Activity, ListOrdered, Newspaper } from 'lucide-react';

const panel = 'min-w-0 panel p-4 sm:p-6';
const heading = 'mb-4 flex items-center gap-2 text-lg font-semibold [&>svg]:size-5 [&>svg]:text-primary';
const input = 'mt-2 block min-h-11 w-full field p-3 font-normal';

export default async function AdminPage() {
    const { catalog, stories, jobs, registrations, sessions, saves, active } = await administration();
    return (
        <div className="mx-auto max-w-6xl space-y-5 text-sm text-muted-foreground wrap-anywhere">
            <h1 className="text-2xl font-semibold sm:text-3xl">Administration</h1>
            <section className={panel}>
                <h2 className={heading}><Activity aria-hidden />Account activity</h2>
                <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                    {Object.entries({ 'Signups · 7 days': registrations, 'Unexpired sessions': sessions,
                        'Saved stocks · 7 days': saves, 'Active rules': active }).map(([label, count]) =>
                        <div key={label} className="flex flex-col justify-between gap-1">
                            <dt>{label}</dt><dd className="text-2xl font-semibold text-foreground">{count}</dd>
                        </div>)}
                </dl>
                <h2 className="mt-5 border-t pt-4 font-semibold">Recorded job outcomes</h2>
                <dl className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    {jobs.map(job => <div key={job.name} className="rounded-lg bg-muted p-3">
                        <dt className="mb-2 font-medium text-foreground">{job.name}</dt>
                        <dd className="space-y-1">{job.counts.length ? job.counts.map(item => (
                            <span key={item.status} className="flex justify-between gap-2">
                                <span className="capitalize">{item.status.replace(/([A-Z])/g, ' $1').toLowerCase()}</span>
                                <strong className="text-foreground">{item.count}</strong>
                            </span>
                        )) : 'No outcomes recorded'}</dd>
                    </div>)}
                </dl>
            </section>
            <div className="grid items-start gap-5 lg:grid-cols-[2fr_3fr]">
                <section className={panel}>
                    <h2 className={heading}><ListOrdered aria-hidden />Dashboard catalog</h2>
                    <AdminForm operation="catalog" version={catalog.version} label="Save catalog">
                        <label className="block font-medium text-foreground">US symbols in display order
                            <textarea className={input} name="symbols" rows={4} required maxLength={400}
                                aria-describedby="catalog-help" defaultValue={catalog.symbols.join(', ')} />
                        </label>
                        <p id="catalog-help">Enter 1–12 unique tickers separated by commas or spaces. Saving replaces the dashboard list.</p>
                    </AdminForm>
                </section>
                <section className={panel}>
                    <h2 className={heading}><Newspaper aria-hidden />News desk</h2>
                    <AdminForm operation="draft" version={0} label="Save draft">
                        <label className="block font-medium text-foreground">Headline
                            <input className={input} name="title" maxLength={120} required aria-describedby="draft-help" />
                        </label>
                        <label className="block font-medium text-foreground">Update (plain text)
                            <textarea className={input} name="body" rows={4} maxLength={1500} required aria-describedby="draft-help" />
                        </label>
                        <p id="draft-help">Up to 120 characters for the headline and 1,500 for the update. Avoid angle brackets.</p>
                    </AdminForm>
                </section>
            </div>
            <section className={panel}>
                <h2 className={heading}>Editorial updates</h2>
                {!stories.length && <p>No updates yet. Save a draft in the news desk to review it here.</p>}
                {stories.map(story => (
                    <article key={story._id} className="grid items-start gap-4 border-t py-5 last:pb-0 sm:grid-cols-[1fr_auto]">
                        <div className="min-w-0 space-y-2">
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                                <span className="rounded-full bg-muted px-3 py-1 font-semibold text-foreground">
                                    {story.published ? 'Published' : 'Draft'}
                                </span>
                                <span>Updated <NewsTime date={story.updated} /></span>
                            </div>
                            <h3 className="text-base font-semibold">{story.title}</h3>
                            <p className="max-w-prose leading-6">{story.body}</p>
                        </div>
                        <AdminForm operation={story.published ? 'unpublish' : 'publish'} version={story.version}
                            title={story.title} label={story.published ? 'Unpublish' : 'Publish'}>
                            <input type="hidden" name="id" value={story._id} />
                        </AdminForm>
                    </article>
                ))}
            </section>
        </div>
    );
}
