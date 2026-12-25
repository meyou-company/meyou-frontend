import { useCallback, useEffect, useRef, useState } from 'react';

/** Accessibility attributes of a field with an error shown in the element `id`. */
export const fieldErrorProps = (id, error) => ({
  'aria-invalid': error ? true : undefined,
  'aria-describedby': error ? id : undefined,
});

/**
 * A refused submit for screen readers and the keyboard: all errors are said at once (`FormErrorsAlert`)
 * and focus goes to the first wrong field (it has `aria-invalid`), which reads its own error.
 */
export function useFormErrors() {
  const formRef = useRef(null);
  const [report, setReport] = useState({ attempt: 0, messages: [] });

  const reportErrors = useCallback((errors) => {
    const messages = Object.values(errors).filter(Boolean);
    setReport((prev) => ({ attempt: prev.attempt + 1, messages }));
  }, []);

  useEffect(() => {
    if (report.attempt) formRef.current?.querySelector('[aria-invalid="true"]')?.focus();
  }, [report]);

  return { formRef, report, reportErrors };
}
