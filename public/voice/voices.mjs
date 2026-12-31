// The voices a professor can have, as Kyutai made them from recordings free to use (CC0, CC BY or public domain). The ones it made
// from non-commercial recordings (cosette, jean) are left out.
const ENGLISH = {
  alba: { size: 6244152, sha256: "5850f417028fb2bf6de31e5e395e56ee7a21ac0e52ef31aebd4a6a2847d72e9c" },
  anna: { size: 7620408, sha256: "626a19a37e3cbf5cac1e6893748c3f0dd2081b26b1ce787ae0deb42cb1ddb7f6" },
  azelma: { size: 7178040, sha256: "3073cbb90cd659fbfe15aa38449ddd4588c6d6c1a1de64fa36422bbb95f96b4e" },
  bill_boerst: { size: 6539064, sha256: "a4510681c5ca6ac978b9fee83fc8a0d6569f7627b380caab0c5d23c53e4c0607" },
  caro_davy: { size: 5064504, sha256: "90309a130521328aa79f33b5ccc6008ba26163f621967455c0ed5c7b9e2854fd" },
  charles: { size: 6195000, sha256: "007c66f069aa3a564139974e5d4e1e1902ae95d91e76963bee64f4309a75cf8f" },
  eponine: { size: 6932280, sha256: "ea923ff050147966af1c7ebd0978fd16f099ead813dfcd1fd2f927d709307f50" },
  eve: { size: 6145848, sha256: "4444e6c2671a068ce385bba95fa6dd079e6432e51979ad1bfccd48d618363412" },
  fantine: { size: 6440760, sha256: "2c3cde0d2324a9bf4d77dc28f9bfb9fe78e8e1f8c29a412f035fb4855b09fda3" },
  george: { size: 5900088, sha256: "566330f66e20f95efd4fbea1e399e26dd84cf8e3ab1606e0114604e473dbc9fd" },
  jane: { size: 7325496, sha256: "f802b7b0ce91578dc5448e1cdf4827695e64a34cc6b2f95989dc335082522887" },
  mary: { size: 5949240, sha256: "fc75f7c7cefa8c0b1957ac564037dfaac053dd067ceeffff27982f87314b5a35" },
  michael: { size: 7128888, sha256: "9f6538650ed3b664ab847d05244f51f04db22ce7ea00e2b285f51d91d6308ce0" },
  paul: { size: 6833976, sha256: "940ebd4c051aec0a9f7802f5ba36f3265be68029f5ae01c4b1322d50cfb4e03d" },
  peter_yearsley: { size: 3639088, sha256: "f0eb3f23bb8e2ce5203a27ee4369ebeba07eda564cecebd84ccbdb4d9507cbca" },
  stuart_bell: { size: 5064504, sha256: "5f1131db588c711127179a65f9eaaeb23b1ff0f5d460352e066c447858abdeb8" },
  vera: { size: 6686520, sha256: "fe136ebb9c88b65803e73ab8fc04fcc7faaa5aa790559bdab3d2382826eea44a" },
};
// the same people, as the Spanish model remembers them
const SPANISH = {
  alba: { size: 6194424, sha256: "694be334ed6dda508b125e22a6ae480036d1c99923cccd92a643a348867f3235" },
  anna: { size: 7816440, sha256: "fe964cdad79e8c2c0d2ca30bc9dc8479c6f38b45b77512975a6e272109367337" },
  azelma: { size: 7963896, sha256: "7fe8e3e2bf5258c73c765f5553478b95386e760ccecbb46fe24c2632b5fd7458" },
  bill_boerst: { size: 6735096, sha256: "5b95f21e267bd88357fbb4fe3cba173d9e4ba39ade8f386bb004a293ab5b470f" },
  caro_davy: { size: 5260536, sha256: "d07fb793439eca0e2d650e5c8b49f21b829351ca76e9525f9ab39c136ceaf079" },
  charles: { size: 6194424, sha256: "d620942926b0a30dcf002212221c89bb4f3b8b9b9bd2cc7d034c5e1c792a675f" },
  eponine: { size: 6931704, sha256: "06e688d7b179125afc56009a0f9d263768daa2c9ac3a0c7d07d70e411c01d5a7" },
  eve: { size: 6538488, sha256: "3fdb6a2ddd06f339b015ec90aea2ea004c260fe463c9526e020249b307096a41" },
  fantine: { size: 6538488, sha256: "7941dd5a2666afc6db9dadfcd27ee0255df89b50227cbd9628a3c0f280ff6f91" },
  george: { size: 6243576, sha256: "da140d63300c46c31b49ec26402a0b4efed5d773da8310cf4ccca115853cdc87" },
  jane: { size: 7374072, sha256: "1bf9bfe3172412c44d0c7227e49eeb40b060f6833e2f6f365f0bbcde757afd09" },
  mary: { size: 6194424, sha256: "9a2ccf97785a059592b3e56c6277ec1091b997e38452c69dd3f0e10ba1096603" },
  michael: { size: 7275768, sha256: "ca3dfdaff6a2bf70ef9b2ab69bc66dce6d16fb06d4d7473be92610d3e43e9e15" },
  paul: { size: 6980856, sha256: "fcd677f0459352f7cdf62d7a1424a663bd49fc8921fb2b8e346ef9b45c92dd04" },
  peter_yearsley: { size: 3736816, sha256: "088277ee6dbb17f00ac3519dd41c0c7dd5b977b4b946f173f6122f513d1921a7" },
  stuart_bell: { size: 5260536, sha256: "3182401767b42c6c6cf42c08047c939a903c9fb8895633e0b71bca65c6b476b0" },
  vera: { size: 6735096, sha256: "65787d133a1a55bc26ce50bb9cc0a992e8343b3ab006e27c2e755239512cd727" },
};
export const VOICES = { en: ENGLISH, es: SPANISH };
