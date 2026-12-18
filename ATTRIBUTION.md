# Attribution

## Anatomy data: BodyParts3D

The 3D anatomy in `public/model/body.bin` and `public/model/body.json` is derived from BodyParts3D.

BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International.

- Licence: Creative Commons Attribution 4.0 International, https://creativecommons.org/licenses/by/4.0/
- Project page: https://lifesciencedb.jp/bp3d/
- Data archive: https://dbarchive.biosciencedbc.jp/en/bodyparts3d/ (DOI 10.18908/lsdba.nbdc00837-000)
- Paper: Mitsuhashi N, Fujieda K, Tamura T, Kawamoto S, Takagi T, Okubo K. BodyParts3D: 3D structure database for anatomical concepts. Nucleic Acids Research 37 (2009) D782-D785. doi:10.1093/nar/gkn613

The meshes used here are from BodyParts3D release 3.0 (2011-09-15), which was first published under CC BY-SA 2.1 Japan; the Database Center for Life Science now publishes BodyParts3D under CC BY 4.0. The files were taken from the STL conversion at https://github.com/Kevin-Mattheus-Moerman/bodyparts3d.

### Changes made

- Converted from millimetres, Z-up to metres, Y-up.
- Each part's triangle count reduced (simplified) so the whole body loads in a browser.
- Parts grouped into layers (skin, muscles, skeleton, organs, heart, lungs, blood vessels, brain) and given colours.
- Skinning weights, joint positions, blood-flow paths and the limb and head vessels drawn as tubes were added by this project. BodyParts3D has no limb blood vessels, so those are simplified paths, not anatomy data.
- Hair, eyebrows and gums were left out.

The scripts that make these changes are in `tools/`.

## Code libraries

- three.js, MIT licence, https://threejs.org
- meshoptimizer (build step and decoder), MIT licence, https://github.com/zeux/meshoptimizer
