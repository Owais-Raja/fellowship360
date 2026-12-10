import { createContext, useContext } from 'react';

/** Set by <Field>; read by Input, Select and Textarea to wire id, aria-describedby and aria-invalid. */
export const FieldContext = createContext(null);

export const useFieldContext = () => useContext(FieldContext);
