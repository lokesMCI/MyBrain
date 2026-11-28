import { useState, useSyncExternalStore } from 'react';
import { Settings, LoaderCircle } from 'lucide-react';
import { toast } from 'sonner';
import { api, getBackendConnection, getBackendRevision, setBackendUrl } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Sheet, Field } from './controls';

export function BackendSettings() {
  const { t } = useI18n();
  useSyncExternalStore(api.onChange, getBackendRevision, () => 0);
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState('');
  const [pending, setPending] = useState(false);
  const save = async (value: string) => {
    setPending(true);
    try {
      await setBackendUrl(value);
      setUrl(getBackendConnection().url);
      toast.success(t('connectionSaved'));
      setOpen(false);
    } catch (e) { toast.error(e instanceof Error ? e.message : t('invalidForm')); }
    finally { setPending(false); }
  };
  return <>
    <Button variant="ghost" size="icon" aria-label={t('backendSettings')} title={t('backendSettings')}
      className="size-8 shrink-0" onClick={() => { setUrl(getBackendConnection().url); setOpen(true); }}>
      <Settings className="size-4" />
    </Button>
    <Sheet title={t('backendSettings')} open={open} onClose={() => { if (!pending) setOpen(false); }}>
      <form className="space-y-4" onSubmit={e => { e.preventDefault(); void save(url); }}>
        <Field label={t('backendUrl')}>
          <Input aria-label={t('backendUrl')} type="url" value={url} placeholder="https://backend.example.com" autoComplete="off" spellCheck={false}
            onChange={e => setUrl(e.target.value)} disabled={pending} />
        </Field>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={pending}>{pending && <LoaderCircle className="size-4 animate-spin" />}{t('applyConnection')}</Button>
          <Button type="button" variant="outline" disabled={pending} onClick={() => void save('')}>{t('useMock')}</Button>
        </div>
        <span className="text-xs font-semibold text-muted-foreground">{api.mode}</span>
      </form>
    </Sheet>
  </>;
}