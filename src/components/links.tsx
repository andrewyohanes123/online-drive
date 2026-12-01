import { Anchor, Button, Menu, NavLink } from '@mantine/core'
import type {
  AnchorProps,
  ButtonProps,
  MenuItemProps,
  NavLinkProps,
} from '@mantine/core'
import { createLink } from '@tanstack/react-router'
import type { LinkComponent } from '@tanstack/react-router'

// Mantine components wired into TanStack Router's typed <Link> (keeps `to`/`params` type-safe).

type AnchorBase = Omit<AnchorProps, 'href'> &
  Omit<React.ComponentPropsWithRef<'a'>, keyof AnchorProps>
function AnchorBaseComponent(props: AnchorBase) {
  return <Anchor {...props} />
}
const CreatedAnchorLink = createLink(AnchorBaseComponent)
export const AnchorLink: LinkComponent<typeof AnchorBaseComponent> = (
  props,
) => <CreatedAnchorLink preload="intent" {...props} />

type ButtonBase = ButtonProps &
  Omit<React.ComponentPropsWithRef<'a'>, keyof ButtonProps>
function ButtonBaseComponent(props: ButtonBase) {
  return <Button component="a" {...props} />
}
const CreatedButtonLink = createLink(ButtonBaseComponent)
export const ButtonLink: LinkComponent<typeof ButtonBaseComponent> = (
  props,
) => <CreatedButtonLink preload="intent" {...props} />

type NavLinkBase = NavLinkProps &
  Omit<React.ComponentPropsWithRef<'a'>, keyof NavLinkProps>
function NavLinkBaseComponent(props: NavLinkBase) {
  return <NavLink component="a" {...props} />
}
const CreatedNavLink = createLink(NavLinkBaseComponent)
export const NavLinkLink: LinkComponent<typeof NavLinkBaseComponent> = (
  props,
) => <CreatedNavLink preload="intent" {...props} />

type MenuItemBase = MenuItemProps &
  Omit<React.ComponentPropsWithRef<'a'>, keyof MenuItemProps>
function MenuItemBaseComponent(props: MenuItemBase) {
  return <Menu.Item component="a" {...props} />
}
const CreatedMenuItemLink = createLink(MenuItemBaseComponent)
export const MenuItemLink: LinkComponent<typeof MenuItemBaseComponent> = (
  props,
) => <CreatedMenuItemLink {...props} />
