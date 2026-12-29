import { z } from 'zod';

export const instantSchema = z.iso.datetime({ precision: 3 });
export const textSchema = (max: number) => z.string().max(max);
