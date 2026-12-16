import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { FileTextIcon, ImageIcon, PaperclipIcon, PlusIcon } from 'lucide-react';
import type { SiteSurvey } from '../../../types/records';
import { useFormat } from '../../../lib/format';
import { useCommand } from '../../../lib/api/useCommand';
import { errorText } from '../../../lib/api/errorText';
import { fileSize } from '../../../utils/readUpload';
import { useEmployeeById } from '../../../hooks/useLookups';
import { Button } from '../../../components/ui/Button';
import { Dialog } from '../../../components/ui/Dialog';
import { EmptyState } from '../../../components/ui/EmptyState';
import { FormDialog } from '../../../components/ui/FormDialog';
import { presalesRepository } from '../repository';
import { surveyAttachmentSchema } from '../schemas';

/** Photos and documents captured on a site survey: previews, and upload for those who may edit surveys. */
export function SurveyAttachmentsDialog({
  survey,
  canEdit,
  onClose
}: {
  survey: SiteSurvey | null;
  canEdit: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const employeeById = useEmployeeById();
  const upload = useCommand(presalesRepository.addSurveyAttachment);
  const [adding, setAdding] = useState(false);
  const files = survey?.attachments ?? [];

  return (
    <>
      <Dialog
        open={survey !== null && !adding}
        onClose={onClose}
        size="lg"
        title={t('surveys.attachment.title')}
        description={survey ? `${survey.code} · ${f.l(survey.title)}` : undefined}
        footer={
          <Button
            size="sm"
            variant="primary"
            icon={<PlusIcon />}
            disabledReason={canEdit ? undefined : t('common.noPermission')}
            onClick={() => setAdding(true)}
          >
            {t('surveys.attachment.add')}
          </Button>
        }
      >
        {files.length === 0 ? (
          <EmptyState icon={PaperclipIcon} title={t('surveys.attachment.empty')} className="py-6" />
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {files.map((file) => (
              <li key={file.id} className="overflow-hidden rounded-lg border border-line">
                {file.type.startsWith('image/') ? (
                  <a href={file.url} target="_blank" rel="noreferrer">
                    <img src={file.url} alt={file.name} className="h-36 w-full bg-surface-2 object-cover" />
                  </a>
                ) : (
                  <a
                    href={file.url}
                    target="_blank"
                    rel="noreferrer"
                    className="flex h-36 items-center justify-center bg-surface-2 text-fg-muted"
                  >
                    <FileTextIcon className="size-10" />
                  </a>
                )}
                <div className="space-y-0.5 px-3 py-2 text-xs">
                  <p className="flex items-center gap-1.5 truncate font-medium text-fg">
                    {file.type.startsWith('image/') ? (
                      <ImageIcon className="size-3.5 shrink-0" />
                    ) : (
                      <FileTextIcon className="size-3.5 shrink-0" />
                    )}
                    <span className="truncate">{file.name}</span>
                  </p>
                  <p className="text-fg-subtle">
                    {fileSize(file.size)} · {f.l(employeeById(file.uploadedBy)?.name)} · {f.date(file.uploadedAt)}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Dialog>

      <FormDialog
        key={adding ? 'open' : 'closed'}
        schema={surveyAttachmentSchema}
        serverError={upload.error}
        open={survey !== null && adding}
        onClose={() => setAdding(false)}
        title={t('surveys.attachment.add')}
        description={survey?.code}
        submitLabel={t('surveys.attachment.upload')}
        busy={upload.isPending}
        fields={[
          {
            name: 'file',
            label: t('surveys.attachment.file'),
            type: 'file',
            accept: 'image/*,application/pdf',
            hint: t('surveys.attachment.hint'),
            required: true,
            full: true
          }
        ]}
        onSubmit={({ file }) =>
          survey &&
          upload.mutate(
            { id: survey.id, name: file.name, type: file.type, size: file.size, url: file.dataUrl },
            {
              onSuccess: () => {
                toast.success(t('surveys.attachment.addedToast'));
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
