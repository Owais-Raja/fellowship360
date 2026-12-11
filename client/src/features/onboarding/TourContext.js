import { createContext, useContext } from 'react';

export const TourContext = createContext(null);

const INERT = Object.freeze({ enabled: false, tours: [], active: null, start() {}, restart() {}, statusOf: () => null });

/** The tour controls. Outside a provider (or for officers) it is inert, so a Help button can simply not render. */
export const useTours = () => useContext(TourContext) ?? INERT;
