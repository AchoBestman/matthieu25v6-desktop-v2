import { AvatarImage } from "@/components/ui/avatar";
import { useFlag } from "@/lib/flags";

type LangueFlagProps = Omit<React.ComponentProps<typeof AvatarImage>, "src"> & {
  code: string; // nom du drapeau (voir flagCodeOf)
  fallbackCode?: string; // pays de la langue, si le drapeau est introuvable
};

const LangueFlag = ({ code, fallbackCode, ...props }: LangueFlagProps) => {
  const src = useFlag(code, fallbackCode);
  return <AvatarImage {...props} src={src} />;
};

export default LangueFlag;
