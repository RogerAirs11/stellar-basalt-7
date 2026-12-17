import React, {createContext, useContext} from 'react';

// Render the actual destination, including for copy-link and open-in-new-tab.
// Core owns root paths; alternate shells supply their local URL mapping.
export const WorkbenchHref = createContext<(path:string)=>string>(path=>path);
export function WorkbenchLink({href,...props}:React.ComponentPropsWithoutRef<'a'> & {href:string}) {
  const resolve=useContext(WorkbenchHref);
  return <a {...props} href={resolve(href)} />;
}
