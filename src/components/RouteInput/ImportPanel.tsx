import { useRef, useState } from 'react';
import type { RouteController } from '../../hooks/useRoute/useRoute';
import { cx } from '../../utils/format/classNames';
import controls from '../common/controls.module.css';
import { Icon } from '../common/Icon';
import styles from './RouteInput.module.css';

/** Routen-Import: GPX-Datei (Datei wählen oder hineinziehen) und Google-Maps-Routenlink. */
export function ImportPanel({ controller }: { controller: RouteController }) {
  const [open, setOpen] = useState(false);
  const [link, setLink] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const importFile = (file: File | undefined) => {
    if (file) void controller.importGpx(file);
  };

  return (
    <section
      className={cx(styles.importPanel, dragOver && styles.importDragOver)}
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        setDragOver(true);
        setOpen(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(event) => {
        if (!event.dataTransfer.files.length) return;
        event.preventDefault();
        setDragOver(false);
        importFile(event.dataTransfer.files[0]);
      }}
    >
      <button type="button" className={styles.importToggle} onClick={() => setOpen((value) => !value)} aria-expanded={open}>
        <Icon name="upload" size={16} />
        <span>Route importieren</span>
        <Icon name={open ? 'chevronUp' : 'chevronDown'} size={16} />
      </button>

      {open && (
        <div className={styles.importBody}>
          <div className={styles.importRow}>
            <button type="button" className={cx(controls.btn, controls.secondary, controls.small)} onClick={() => fileInput.current?.click()}>
              <Icon name="upload" size={16} /> GPX-Datei wählen
            </button>
            <span className={styles.importNote}>oder Datei hierher ziehen</span>
            <input
              ref={fileInput}
              type="file"
              accept=".gpx,application/gpx+xml,application/xml,text/xml"
              hidden
              onChange={(event) => {
                importFile(event.target.files?.[0]);
                event.target.value = '';
              }}
            />
          </div>
          <div className={styles.importRow}>
            <input
              className={styles.input}
              value={link}
              placeholder="Google-Maps-Routenlink einfügen"
              aria-label="Google-Maps-Routenlink"
              onChange={(event) => setLink(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  if (link.trim() && controller.importMapsLink(link)) setLink('');
                }
              }}
            />
            <button
              type="button"
              className={cx(controls.btn, controls.secondary, controls.small)}
              disabled={!link.trim()}
              onClick={() => {
                if (controller.importMapsLink(link)) setLink('');
              }}
            >
              <Icon name="link" size={16} /> Übernehmen
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
