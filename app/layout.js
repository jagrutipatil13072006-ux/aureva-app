import './globals.css';
export const metadata = { title: 'AUREVA' };
export default function Layout({ children }) {
  return (<html lang="en"><body><header><h1>AUREVA</h1><p>Your health. Your doctor. One intelligent connection.</p></header><main>{children}</main></body></html>);
}
