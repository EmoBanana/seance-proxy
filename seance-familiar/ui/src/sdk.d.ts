// Local declaration of the parts of @kirocrew/app-sdk this app uses.
// The dashboard provides the module at run time; it is not installed from npm.

declare module '@kirocrew/app-sdk' {
  export interface AppApi {
    get<T = unknown>(path: string, init?: RequestInit): Promise<T>
    post<T = unknown>(path: string, body?: unknown, init?: RequestInit): Promise<T>
    put<T = unknown>(path: string, body?: unknown, init?: RequestInit): Promise<T>
    patch<T = unknown>(path: string, body?: unknown, init?: RequestInit): Promise<T>
    del<T = unknown>(path: string, init?: RequestInit): Promise<T>
  }
  /** Non-2xx responses from AppApi. */
  export interface AppApiError extends Error {
    readonly status: number
    readonly body: string
  }
  export interface AppInfo {
    name: string
    version: string
    permissions: { api: string[]; events: string[] }
    active?: boolean
  }
  export function useAppApi(): AppApi
  export function useAppInfo(): AppInfo
  export function useAppEvents(event: string, cb: (data: unknown) => void): void
  export function useNotify(): (message: string, opts?: { type?: 'info' | 'success' | 'error' }) => void
  export function useNavBadge(): (count: number) => void
}

declare module '@kirocrew/app-sdk/ui' {
  import type * as React from 'react'

  type Div = Omit<React.ComponentPropsWithoutRef<'div'>, 'dangerouslySetInnerHTML'>
  type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & { danger?: boolean; primary?: boolean; busy?: boolean }

  export function Card(props: Div): React.JSX.Element
  export function CardTitle(props: Omit<React.ComponentPropsWithoutRef<'h3'>, 'dangerouslySetInnerHTML'>): React.JSX.Element
  export const Btn: React.ForwardRefExoticComponent<ButtonProps & React.RefAttributes<HTMLButtonElement>>
  export const Input: React.ForwardRefExoticComponent<React.InputHTMLAttributes<HTMLInputElement> & React.RefAttributes<HTMLInputElement>>
  export function Badge(
    props: { variant: 'ok' | 'err' | 'warn' | 'aim' | 'muted'; children: React.ReactNode } & Omit<React.ComponentPropsWithoutRef<'span'>, 'children' | 'dangerouslySetInnerHTML'>,
  ): React.JSX.Element
  export function EmptyState(props: { icon: React.ReactNode; title: string; subtitle?: string; action?: React.ReactNode; testId?: string }): React.JSX.Element
  export function PageHeader(props: { title: React.ReactNode; subtitle?: string; actions?: React.ReactNode }): React.JSX.Element
  export const Toggle: React.ForwardRefExoticComponent<
    { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; busy?: boolean; label?: string; describedBy?: string; id?: string; tone?: 'accent' | 'muted' } & React.RefAttributes<HTMLButtonElement>
  >
}
