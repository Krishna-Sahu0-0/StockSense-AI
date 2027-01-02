import LoadingRows from '@/components/LoadingRows';

export default function LoadingPreferences() {
    return (
        <div className="panel mx-auto max-w-2xl p-5">
            <LoadingRows label="Loading notification preferences…" rows={5} />
        </div>
    );
}
