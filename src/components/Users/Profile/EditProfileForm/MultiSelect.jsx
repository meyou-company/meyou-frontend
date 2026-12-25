import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import Select, { components } from 'react-select';
import { useTranslation } from 'react-i18next';
import VisibilityToggle from './VisibilityToggle';
import './MultiSelect.scss';

const DESKTOP_VISIBLE = 5;
const TABLET_VISIBLE = 3;
const MOBILE_VISIBLE = 1;

function useVisibleCount() {
  const [count, setCount] = useState(DESKTOP_VISIBLE);

  useEffect(() => {
    const update = () => {
      if (window.innerWidth < 480) setCount(MOBILE_VISIBLE);
      else if (window.innerWidth < 768) setCount(TABLET_VISIBLE);
      else setCount(DESKTOP_VISIBLE);
    };

    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  return count;
}

export default function MultiSelect({
  value = [],
  onChange,
  options = [],
  disabled = false,
  max = 10,
  placeholder = '',
  onBlur,
  error,
  maxItemsNote,
  selectProps = {},
  className = '',

  showStar,
  showVisibility = false,
  visibilityValue = false,
  onVisibilityChange,
  visibilityLabel = 'Показувати в профілі',
}) {
  const { t } = useTranslation();
  const visibleCount = useVisibleCount();

  const [open, setOpen] = useState(false);
  const wrapperRef = useRef(null);
  const popoverRef = useRef(null);
  const buttonRef = useRef(null);

  const [pos, setPos] = useState({ top: 0, left: 0 });

  const handleRemove = (item) => {
    const next = value.filter((v) => v.value !== item.value);
    onChange(next);
  };

  const handleChange = (arr) => {
    const limited = (arr || []).slice(0, max);

    Promise.resolve().then(() => {
      onChange?.(limited);
    });
  };

  useEffect(() => {
    setOpen(false);
  }, [value]);

  // close popover on outside click
  useEffect(() => {
    const handler = (e) => {
      if (!wrapperRef.current?.contains(e.target) && !popoverRef.current?.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const MultiValue = (props) => {
    const selected = props.getValue();

    if (props.index < visibleCount) {
      return <components.MultiValue {...props} />;
    }

    if (props.index === visibleCount) {
      const hidden = selected.slice(visibleCount);

      const togglePopover = () => {
        if (!buttonRef.current) return;

        const rect = buttonRef.current.getBoundingClientRect();

        setPos({
          top: rect.bottom + window.scrollY + 8,
          left: rect.left + window.scrollX,
        });

        setOpen((o) => !o);
      };

      return (
        <div className="more-badge" ref={wrapperRef}>
          <button
            ref={buttonRef}
            type="button"
            className="more-button"
            onMouseDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              togglePopover();
            }}
            onClick={(e) => e.detail === 0 && togglePopover()}
            aria-expanded={open}
          >
            +{hidden.length}
          </button>

          {open &&
            createPortal(
              <div
                className="more-popover"
                data-modal-scroll-portal
                ref={popoverRef}
                style={{
                  position: 'absolute',
                  top: pos.top,
                  left: pos.left,
                  zIndex: 9999,
                }}
                onMouseDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                }}
              >
                {hidden.map((item) => (
                  <div key={item.value} className="popover-item">
                    <span>{item.label}</span>

                    <button
                      type="button"
                      className="remove-btn"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        handleRemove(item);
                      }}
                      // detail 0: Enter or Space; the mouse is handled above
                      onClick={(e) => e.detail === 0 && handleRemove(item)}
                      aria-label={`${t('common.delete')}: ${item.label}`}
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>,
              document.body
            )}
        </div>
      );
    }

    return null;
  };

  return (
    <div className={`field ${className}`.trim()}>
      <div className="field__wrap select-wrap">
        {showStar && <span className="field__star">*</span>}
        <Select
          classNamePrefix="rs"
          isMulti
          isDisabled={disabled}
          placeholder={placeholder}
          aria-label={placeholder}
          value={value}
          options={options}
          components={{ MultiValue }}
          onChange={handleChange}
          onBlur={onBlur}
          isOptionDisabled={() => value?.length >= max}
          {...selectProps}
        />
      </div>

      <div className="field__meta">
        {maxItemsNote ? <span className="field__note">{maxItemsNote}</span> : null}
        <span className="field__counter">
          {value.length}/{max}
        </span>
      </div>

      {error && <div className="field__hint">{error}</div>}
      {showVisibility && (
        <VisibilityToggle
          checked={visibilityValue}
          onChange={onVisibilityChange}
          label={visibilityLabel}
        />
      )}
    </div>
  );
}
