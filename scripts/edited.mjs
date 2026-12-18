// Produce example Fieldline cases, including asymmetric pairs.
import {configuration, vary} from '../src/model.js'
import {prepare} from '../src/cases.js'
const thin=vary(vary(configuration('G001'),'width',95e-6),'thickness',17.5e-6)
thin.dielectrics.below[0].relativePermittivity=3.48
const pair=vary(configuration('G019'),'gap',80e-6)
pair.tracesLinked=false
pair.traces[1].widthBaseM=135e-6
pair.traces[1].thicknessM=18e-6
const broad=configuration('G034')
broad.lateralOffsetM=-85e-6
broad.between[0].thicknessM=78e-6
const cp=vary(configuration('G075'),'delta',-8e-6)
cp.clearancesLinked=false
cp.clearanceRightM=75e-6
const strip=configuration('G016')
strip.dielectrics.above[0].thicknessM=60e-6
strip.dielectrics.below[1].relativePermittivity=3.1
const coated=vary(configuration('G003'),'mask',24e-6)
coated.traces[0].taper.basis='explicit-starting-foil'
coated.traces[0].taper.startingCopperThicknessM=17.5e-6
const configurations=[thin,pair,broad,cp,strip,coated].map(c=>prepare({...c,id:'edited-'+c.recipeId}))
console.log(JSON.stringify({formatVersion:2,configurations},null,2))
