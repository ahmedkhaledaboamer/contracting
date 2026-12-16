import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { DownloadIcon, FileTextIcon, ImageIcon, PaperclipIcon, UploadIcon } from 'lucide-react';
import type { Submittal } from '../../../types/records';
import { SUBMITTAL_FILE_ACCEPT } from '../../../config/submittalFiles';
import { useFormat } from '../../../lib/format';
import { errorText } from '../../../lib/api/errorText';
import { fileSize } from '../../../utils/readUpload';
import { useEmployeeById } from '../../../hooks/useLookups';
import { Button } from '../../../components/ui/Button';
import { Dialog } from '../../../components/ui/Dialog';
import { EmptyState } from '../../../components/ui/EmptyState';
import { FormDialog } from '../../../components/ui/FormDialog';
import { useAddSubmittalFile } from '../recordsApi';
import { submittalFileSchema } from '../schemas';

/** Drawings and documents of a submittal: download, and upload while it is not approved. */
export function SubmittalFilesDialog({
  submittal,
  canEdit,
  onClose
}: {
  submittal: Submittal | null;
  canEdit: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const employeeById = useEmployeeById();
  const upload = useAddSubmittalFile();
  const [adding, setAdding] = useState(false);
  const files = submittal?.files ?? [];
  const reason = !canEdit
    ? t('common.noPermission')
    : submittal?.status === 'approved'
      ? t('crmForms.blocked.submittalApproved')
      : undefined;

  return (
    <>
      <Dialog
        open={submittal !== null && !adding}
        onClose={onClose}
        size="lg"
        title={t('crmForms.submittalFiles.title')}
        description={submittal ? `${submittal.code} · ${f.l(submittal.title)}` : undefined}
        footer={
          <Button
            size="sm"
            variant="primary"
            icon={<UploadIcon />}
            disabledReason={reason}
            onClick={() => setAdding(true)}
          >
            {t('crmForms.submittalFiles.add')}
          </Button>
        }
      >
        {files.length === 0 ? (
          <EmptyState icon={PaperclipIcon} title={t('crmForms.submittalFiles.empty')} className="py-6" />
        ) : (
          <ul className="divide-y divide-line rounded-lg border border-line">
            {files.map((file) => (
              <li key={file.id} className="flex items-center gap-3 px-3 py-2.5 text-[13px]">
                {file.type.startsWith('image/') ? (
                  <ImageIcon className="size-4 shrink-0 text-fg-subtle" />
                ) : (
                  <FileTextIcon className="size-4 shrink-0 text-fg-subtle" />
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{file.name}</span>
                  <span className="block text-xs text-fg-subtle">
                    {fileSize(file.size)} · {f.l(employeeById(file.uploadedBy)?.name)} · {f.date(file.uploadedAt)}
                  </span>
                </span>
                <a
                  href={file.url}
                  download={file.name}
                  aria-label={t('common.download')}
                  className="flex size-8 items-center justify-center rounded-lg text-fg-muted hover:bg-surface-2 hover:text-fg"
                >
                  <DownloadIcon className="size-4" />
                </a>
              </li>
            ))}
          </ul>
        )}
      </Dialog>

      <FormDialog
        key={adding ? 'open' : 'closed'}
        schema={submittalFileSchema}
        serverError={upload.error}
        open={submittal !== null && adding}
        onClose={() => setAdding(false)}
        title={t('crmForms.submittalFiles.add')}
        description={
          submittal ? `${submittal.code} · ${t('submittals.col.revision')} ${f.number(submittal.revision)}` : undefined
        }
        submitLabel={t('crmForms.submittalFiles.upload')}
        busy={upload.isPending}
        fields={[
          {
            name: 'file',
            label: t('crmForms.submittalFiles.file'),
            type: 'file',
            accept: SUBMITTAL_FILE_ACCEPT,
            hint: t('crmForms.submittalFiles.hint'),
            required: true,
            full: true
          }
        ]}
        onSubmit={({ file }) =>
          submittal &&
          upload.mutate(
            { id: submittal.id, name: file.name, type: file.type, size: file.size, url: file.dataUrl },
            {
              onSuccess: () => {
                toast.success(t('crmForms.submittalFiles.added'));
                setAdding(false);
              },
              onError: (error) => toast.error(errorText(t, error))
            }
          )
        }
      />
    </>
  );
}
