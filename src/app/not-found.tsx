import { ButtonLink, Wrap } from "@/components/ui";

export default function NotFound() {
  return (
    <Wrap className="!max-w-xl">
      <h1 className="text-3xl">No encontramos esa página</h1>
      <p className="mb-6 mt-4 text-polvo">Puede que el evento se haya quitado o que el enlace esté mal escrito.</p>
      <ButtonLink href="/eventos">Ver los eventos</ButtonLink>
    </Wrap>
  );
}
