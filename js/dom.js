import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

export const $ = s => document.querySelector(s);
export const $$ = s => [...document.querySelectorAll(s)];
export const show = (el, on) => el.classList.toggle('hidden', !on);

// supabase.js is loaded by a <script> tag before the page's own module.
export const client = auth => globalThis.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, { auth });
export const publicClient = () => client({ persistSession: false, autoRefreshToken: false, detectSessionInUrl: false });

// Supabase returns errors instead of throwing them.
export async function ask(query) {
  const { data, error } = await query;
  if (error) throw error;
  return data;
}

let toastTimer;
export function toast(message) {
  const t = $('#toast');
  t.textContent = message;
  t.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('on'), 4000);
}
