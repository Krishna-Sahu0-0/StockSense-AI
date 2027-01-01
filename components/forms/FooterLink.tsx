import Link from "next/link";

const FooterLink = ({ text, linkText, href }: FooterLinkProps) => {
    return (
        <p className="flex flex-wrap items-center justify-center gap-x-1.5 text-sm text-muted-foreground">
            {text}
            <Link href={href} className="footer-link">
                {linkText}
            </Link>
        </p>
    )
}
export default FooterLink
